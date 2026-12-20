#!/bin/bash
# Manual distribution step. Requires Apple's signing identities in the local
# keychain and the owner's authorization to submit this build for notarization.
set -euo pipefail
: "${YANPI_DEVELOPER_ID:?Set Developer ID Application identity}"
: "${YANPI_NOTARY_PROFILE:?Set the local notarytool profile name}"
export RUNNER_TEMP="$(mktemp -d)"
bash packaging/mac.sh
folder="$RUNNER_TEMP/volume"
app="$folder/YanPi.app"
bin="$app/Contents/MacOS"
identity="$YANPI_DEVELOPER_ID"
cat > "$RUNNER_TEMP/jit.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/></dict></plist>
PLIST
while IFS= read -r -d '' module; do
  codesign --force --timestamp --options runtime --sign "$identity" "$module"
done < <(find "$app/Contents/Resources/core/node_modules" -name '*.node' -print0)
codesign --force --timestamp --options runtime --entitlements "$RUNNER_TEMP/jit.plist" --sign "$identity" "$bin/node"
codesign --force --timestamp --options runtime --sign "$identity" "$app"
codesign --verify --deep --strict "$app"
node packaging/check.mjs "$bin/node" "$app/Contents/Resources/core"
mkdir -p out/signed
if [[ "$(uname -m)" == arm64 ]]; then
  pkg=out/signed/YanPi-macOS-arm64.dmg
  hdiutil create -volname YanPi -srcfolder "$folder" -format UDZO -fs HFS+ "$pkg"
  codesign --timestamp --sign "$identity" "$pkg"
else
  : "${YANPI_INSTALLER_ID:?Set Developer ID Installer identity}"
  pkg=out/signed/YanPi-macOS-x86_64.pkg
  pkgbuild --component "$app" --identifier app.pi312.study --install-location /Applications \
    --version "$(node -p 'require("./package.json").version')" --sign "$YANPI_INSTALLER_ID" "$pkg"
fi
xcrun notarytool submit "$pkg" --keychain-profile "$YANPI_NOTARY_PROFILE" --wait
xcrun stapler staple "$pkg"
node release/receipt.mjs "$pkg"
