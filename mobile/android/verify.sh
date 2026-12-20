#!/bin/bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-35;google_apis;x86_64'
sdkmanager "$image" 'emulator' >/dev/null
echo no | avdmanager create avd -n yanpi -k "$image" -d pixel_6
if [[ ! -w /dev/kvm ]]; then sudo setfacl -m "u:$(whoami):rw" /dev/kvm; fi
emulator -avd yanpi -no-window -noaudio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -no-metrics > "$RUNNER_TEMP/device.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
timeout 120 adb wait-for-device || { tail -30 "$RUNNER_TEMP/device.log"; exit 1; }
for n in {1..120}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb install out/YanPi-Android-preview.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n com.zhuqie123.yanpi.preview/.MainActivity
for n in {1..15}; do
  sleep 2
  adb shell uiautomator dump /sdcard/yanpi.xml >/dev/null || continue
  adb exec-out cat /sdcard/yanpi.xml > "$RUNNER_TEMP/device.xml"
  grep -q '继续阅读' "$RUNNER_TEMP/device.xml" && break
done
adb exec-out screencap -p > "$RUNNER_TEMP/Android.png"
adb shell pidof com.zhuqie123.yanpi.preview
grep -q '继续阅读' "$RUNNER_TEMP/device.xml"
grep -q '复试' "$RUNNER_TEMP/device.xml"
echo 'Android: installed, launched offline and rendered the study library and interview navigation'
