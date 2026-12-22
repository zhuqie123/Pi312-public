#!/bin/bash
set -euo pipefail
root=$(pwd)
build=$(mktemp -d)
tools="$ANDROID_HOME/build-tools/35.0.0"
sdk="$ANDROID_HOME/platforms/android-35/android.jar"
if [[ ! -f "$sdk" || ! -x "$tools/aapt2" ]]; then
  "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platforms;android-35" "build-tools;35.0.0"
fi
export PATH="$tools:$PATH"
mkdir -p "$build/res/drawable" "$build/classes" "$build/dex" out
node mobile/build.mjs "$build/assets" --android
cp mobile/web/icon-512.png "$build/res/drawable/icon.png"
package=com.zhuqie123.yanpi.preview
apk="$root/out/YanPi-Android-preview.apk"
if [[ "${YANPI_ANDROID_CHANNEL:-preview}" == stable ]]; then
  : "${YANPI_KEYSTORE:?Stable releases require the existing distribution keystore}"
  : "${YANPI_ALIAS:?Set the distribution key alias}"
  : "${YANPI_PASS:?Set the keystore password}"
  package=com.zhuqie123.yanpi
  apk="$root/out/YanPi-Android.apk"
fi
sed "s/com.zhuqie123.yanpi.preview/$package/g" mobile/android/MainActivity.java > "$build/MainActivity.java"
sed "s/com.zhuqie123.yanpi.preview/$package/g" mobile/android/AndroidManifest.xml > "$build/AndroidManifest.xml"
aapt2 compile --dir "$build/res" -o "$build/res.zip"
aapt2 link -I "$sdk" --manifest "$build/AndroidManifest.xml" -A "$build/assets" -o "$build/unsigned.apk" "$build/res.zip"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$sdk" -d "$build/classes" "$build/MainActivity.java"
d8 --min-api 26 --lib "$sdk" --output "$build/dex" "$build/classes/${package//.//}/"*.class
(cd "$build/dex" && zip -q "$build/unsigned.apk" classes.dex)
zipalign -f -p 4 "$build/unsigned.apk" "$build/aligned.apk"
# A short-lived, isolated preview key. Never package this key or use it in the Play channel.
if [[ -z "${YANPI_KEYSTORE:-}" ]]; then
  export YANPI_KEYSTORE="$build/test.jks" YANPI_PASS="$(openssl rand -hex 20)" YANPI_ALIAS=preview
  keytool -genkeypair -keystore "$YANPI_KEYSTORE" -storepass:env YANPI_PASS -alias "$YANPI_ALIAS" \
    -keyalg RSA -keysize 3072 -validity 365 -dname "CN=YanPi Preview"
fi
apksigner sign --ks "$YANPI_KEYSTORE" --ks-key-alias "$YANPI_ALIAS" --ks-pass env:YANPI_PASS --out "$apk" "$build/aligned.apk"
apksigner verify --verbose --print-certs "$apk"
aapt dump badging "$apk" | grep -E '^(package|launchable-activity|sdkVersion|targetSdkVersion):'
unzip -p "$apk" assets/bank.js | cmp - "$build/assets/bank.js"
unzip -p "$apk" assets/index.html | cmp - "$build/assets/index.html"
