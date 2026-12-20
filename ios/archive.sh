#!/bin/bash
# Build with the team configured locally in Xcode. No upload or publication.
set -euo pipefail
cd "$(dirname "$0")"
: "${YANPI_TEAM_ID:?请设置 Xcode 中的 Apple Developer Team ID}"
target="${1:-$HOME/Desktop/YanPi-$(date +%Y%m%d-%H%M%S).xcarchive}"
if [[ -e "$target" ]]; then echo "归档已存在，请选择新路径。" >&2; exit 1; fi
xcodebuild -project YanPi.xcodeproj -scheme YanPi -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$target" \
  DEVELOPMENT_TEAM="$YANPI_TEAM_ID" -allowProvisioningUpdates archive
codesign --verify --strict --deep "$target/Products/Applications/YanPi.app"
echo "已生成本地归档 $target"
