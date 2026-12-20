#!/bin/bash
set -euo pipefail
arch=$(uname -m)
base="$RUNNER_TEMP/volume"
app="$base/YanPi.app"
mac="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$mac" "$resources" out "$RUNNER_TEMP/YanPi.iconset"
node packaging/stage.mjs "$resources/core"
cp "$(command -v node)" "$mac/node"
cp desktop/Info.plist "$app/Contents/Info.plist"
icon=ios/YanPi/Assets.xcassets/AppIcon.appiconset/AppIcon.png
for n in 16 32 128 256 512; do
  sips -z "$n" "$n" "$icon" --out "$RUNNER_TEMP/YanPi.iconset/icon_${n}x${n}.png" >/dev/null
  sips -z $((n*2)) $((n*2)) "$icon" --out "$RUNNER_TEMP/YanPi.iconset/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns "$RUNNER_TEMP/YanPi.iconset" -o "$resources/YanPi.icns"
/usr/libexec/PlistBuddy -c 'Add :CFBundleIconFile string YanPi' "$app/Contents/Info.plist"
swiftc -O -target "$arch-apple-macos14.0" desktop/Mac.swift -o "$mac/Pi312"
find "$resources/core/node_modules" -name '*.node' -exec codesign --force --sign - {} \;
codesign --force --sign - "$mac/node"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
# Native Intel runners can stall while attaching a temporary disk image.
# Build a component installer without mounting disks on these hosts.
if [[ "$arch" == x86_64 && "$(sysctl -in sysctl.proc_translated || true)" != 1 ]]; then
  pkg=out/YanPi-macOS-x86_64.pkg
  pkgbuild --component "$app" --install-location /Applications \
    --identifier app.pi312.study --version 0.9.0 "$pkg"
  expanded="$RUNNER_TEMP/expanded"
  pkgutil --expand-full "$pkg" "$expanded"
  installed="$expanded/Payload/YanPi.app/Contents"
  lipo "$installed/MacOS/Pi312" -verify_arch x86_64
  lipo "$installed/MacOS/node" -verify_arch x86_64
  node packaging/check.mjs "$installed/MacOS/node" "$installed/Resources/core"
  exit
fi
ln -s /Applications "$base/Applications"
dmg="out/YanPi-macOS-$arch.dmg"
hdiutil create -volname "YanPi" -srcfolder "$base" -format UDZO -fs HFS+ "$dmg"
hdiutil verify "$dmg"
mount="$RUNNER_TEMP/installed"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$dmg"
trap 'hdiutil detach "$mount"' EXIT
node packaging/check.mjs "$mount/YanPi.app/Contents/MacOS/node" "$mount/YanPi.app/Contents/Resources/core"
