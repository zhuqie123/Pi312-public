# 研pi · iPhone

用 Xcode 16 或更新版本打开 `YanPi.xcodeproj`，选择 `YanPi` 和 iOS 17 以上的 iPhone 模拟器。真机调试需在 Signing 面板选择自己的开发团队。

拾页可粘贴正文或导入可提取文字的 PDF、Markdown、TXT 和拾页剪藏 JSON。资料、问答和复习卡保存在本机，导出 Markdown 只包含标题和正文。

接力阅读默认关闭。电脑端打开拾页的「接力阅读」，在 iPhone 点云朵选择 iCloud 云盘的「研pi进度」文件夹。每份资料首次用「导出正文」复制到另一端，之后打开时按相同正文恢复位置。仅共享正文指纹、位置和时间。桌面端也可用环境变量 `PI312_PROGRESS_DIR` 指定其他共享文件夹。

阅读和制卡可离线使用。提问需在设置中填写兼容 OpenAI Chat Completions 的 HTTPS 接口、模型名称和密钥，调用费用由所选服务收取。

在本目录执行 `swift test` 可验证阅读、问答和复习逻辑。
