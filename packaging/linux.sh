#!/bin/bash
set -euo pipefail
stage="$RUNNER_TEMP/debian"
root="$stage/opt/yanpi"
mkdir -p "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/bin" "$root" out
node packaging/stage.mjs "$root/core"
cp "$(command -v node)" "$root/node"
cp ios/YanPi/Assets.xcassets/AppIcon.appiconset/AppIcon.png "$root/icon.png"
cat > "$stage/usr/bin/yanpi" <<'RUN'
#!/bin/sh
set -e
export PI312_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/Pi312"
export PORT=0
unset NO_OPEN
cd /opt/yanpi/core
printf '%s\n' '研pi 正在打开浏览器。保留此窗口，按 Ctrl+C 退出。'
exec /opt/yanpi/node server.mjs
RUN
chmod 755 "$stage/usr/bin/yanpi"
cat > "$stage/usr/share/applications/yanpi.desktop" <<'DESKTOP'
[Desktop Entry]
Name=研pi
Type=Application
Exec=/usr/bin/yanpi
Icon=/opt/yanpi/icon.png
Terminal=true
Categories=Education;
DESKTOP
cat > "$stage/DEBIAN/control" <<'DEB'
Package: yanpi
Version: 0.9.0
Section: education
Priority: optional
Architecture: amd64
Depends: libc6 (>= 2.31), libstdc++6, xdg-utils
Maintainer: YanPi <noreply@users.noreply.github.com>
Description: YanPi learning and interview practice
DEB
dpkg-deb --root-owner-group -Zxz -z3 --build "$stage" out/YanPi-Linux-amd64.deb
dpkg-deb -x out/YanPi-Linux-amd64.deb "$RUNNER_TEMP/verified"
path="$RUNNER_TEMP/verified/opt/yanpi"
node packaging/check.mjs "$path/node" "$path/core"
