# 研pi 安装版

| 设备 | 体验方式 |
| --- | --- |
| iPhone、iPad | 用 Safari 打开部署地址，点「分享 → 添加到主屏幕」。首次请联网，在主屏幕版设置里确认离线资源已就绪。 |
| Android 8 及以上 | 使用最新版系统 WebView，打开预览 APK 安装。也可以在 Chrome 中将网页添加到主屏幕。 |
| Windows 10 / 11 x64 | 运行 EXE 安装程序，从开始菜单打开。退出时可右击托盘图标。 |
| macOS 14 及以上 | Apple 芯片选 arm64，Intel 选 x86_64。打开 DMG 后将 YanPi 拖入「应用程序」，或运行对应的 PKG。 |
| Ubuntu、Debian x86-64 | 用软件安装器打开 DEB，在应用菜单里打开研pi。 |

**测试分发**　Windows 没有发布者签名，Mac 仅本机签名且未公证，系统可能阻止启动。请核对来源和校验值。Android 自动构建使用临时测试证书，换包前先从设置导出备份，更换签名需要卸载旧版。正式发行需固定签名并递增版本号。

**本机数据**　电脑安装版已含运行环境，沿用 Pi312 数据目录。Windows 在 `%LOCALAPPDATA%\Pi312`，Mac 在 `~/Library/Application Support/Pi312`，Linux 默认在 `~/.local/share/Pi312`。源码运行的「个人数据」目录需单独备份。手机主屏幕版和 APK 支持拾页正文、复习卡、复试、备份导入导出。两者可用 JSON 备份迁移，恢复会替换本机记录。不同设备和不同安装方式不会自动同步。AI 需联网，按需连接支持跨域的 HTTPS 接口，密钥仅在当前页面使用。

**远程更新**　电脑端可在设置里检查正式版本，Android 在设置中查看官方发布，iPhone 原生版由 Apple 分发。网页版会提示重新打开完成更新。研pi服务接入码和自带 API Key 均可在设置中配置。

## 构建

- 桌面版见 [Desktop installers](.github/workflows/desktop-install.yml)。在干净检出中使用 Node 24 和锁定依赖，产物在 `out/`。
- 主屏幕版和下载中心运行 `node release/build-site.mjs out/web`，将 `out/web/` 放在专用 HTTPS 站点的根目录。Android 和浏览器测试见 [Mobile installers](.github/workflows/mobile-install.yml)。
- [原生 iPhone 版](ios/README.md) 支持 PDF 和可选的阅读位置接力。未签名 IPA 只能供开发使用。在已登录 Xcode 的 Mac 上配置 Apple Developer 团队，运行 `YANPI_TEAM_ID=你的团队编号 bash ios/archive.sh` 生成本地归档。通过 Xcode Organizer 签名分发，归档脚本不会上传。
