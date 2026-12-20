# 研pi · 版本发布

正式下载中心位于站点的 `/download/index.html`，与安装版查询同一仓库的 GitHub Releases 最新稳定版。发布标签采用 `v主版本.次版本.修订号`，每次发版递增，已发布的安装包不要覆盖。预发布、草稿、未提供 SHA-256 或来源不匹配的文件均不提供更新。移动网页版从原站点获取新资源，在用户确认后重新打开。

## 服务与客户端

- 从仓库根目录执行 `node release/server-bundle.mjs out/service`，再用 `node release/verify-server.mjs out/service` 在本机验证。服务器部署见 [服务端配置](../gateway/README.md)。只托管静态页面时，用 `node release/build-site.mjs out/web`。
- 电脑端可在「设置 → 版本与更新」主动查询，或自选每天检查。下载时会重新确认已发布版本并验证文件摘要，不执行下载的程序。检查只向 GitHub 发出公开版本请求。
- Android 正式渠道需要长期保管同一签名密钥并递增 versionCode。内测版包名带 .preview，换渠道前请导出备份。原生 iPhone 通过 App Store 或 TestFlight 更新，IPA 不进公开下载目录。

## 操作员发布步骤

统一 package.json、锁文件、各端版本和构建号，运行 `npm test`，在各平台从同一提交构建。签名凭证保存在操作系统钥匙串、证书库或密钥管理服务中。以下步骤均由发布人员手动执行。

| 平台 | 产生正式安装包和验证记录 |
| --- | --- |
| Windows | 使用安装了 signtool 和 Inno Setup 的环境，设置 YANPI_CERT_THUMBPRINT，执行 `release/windows.ps1`。 |
| macOS | 在目标芯片的 Mac 上配置 YANPI_DEVELOPER_ID、YANPI_NOTARY_PROFILE，Intel 另配 YANPI_INSTALLER_ID。执行 `bash release/mac.sh` 会把签名包提交给 Apple 公证，正式产物在 out/signed。 |
| Android | 配置 YANPI_KEYSTORE、YANPI_ALIAS、YANPI_PASS、YANPI_ANDROID_CERT_SHA256，执行 `YANPI_ANDROID_CHANNEL=stable bash mobile/android/build.sh`。将 Android build-tools 加入 PATH，然后执行 `node release/receipt.mjs out/YanPi-Android.apk`。 |
| Linux | 在 Debian 系统构建后执行 `node release/receipt.mjs out/YanPi-Linux-amd64.deb`，验证版本、架构与包名。 |
| iPhone | 使用 `ios/archive.sh` 归档，从 Xcode Organizer 提交 TestFlight 或 App Store。 |

将同一提交的正式产物、对应的 .verified.json 和版本说明 NOTES.md 放进干净的发布目录。运行 `node release/draft.mjs 发布目录` 只检查文件和输出摘要。核对后加 `--draft` 才会通过 GitHub CLI 上传**草稿**。验证记录用于防止文件混放，发布人仍需核对官方签名和安装测试。复核后在 GitHub 将草稿发布为最新正式版。整个过程不自动发布，误发应先撤回，修复后用更高版本重发。
