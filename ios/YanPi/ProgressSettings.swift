import SwiftUI
import UniformTypeIdentifiers

struct ProgressSettings: View {
    @AppStorage("progressFolder") private var bookmark = Data()
    @Environment(\.dismiss) private var dismiss
    @State private var picking = false
    @State private var problem: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Label(bookmark.isEmpty ? "仅在本机阅读" : "已连接进度文件夹", systemImage: bookmark.isEmpty ? "iphone" : "icloud")
                    Button(bookmark.isEmpty ? "选择进度文件夹" : "重新选择") { picking = true }
                    if !bookmark.isEmpty {
                        Button("停止同步", role: .destructive) { bookmark = Data(); problem = nil }
                    }
                } footer: {
                    Text("在电脑拾页开启接力阅读，再选择 iCloud 云盘里的「研pi进度」。两端分别导入相同正文后，打开资料时接续最近位置。")
                }
                Section {
                    Text("仅共享正文指纹、阅读位置和时间。正文、对话、笔记与密钥留在本机。停止同步后，已写入的进度仍保留在文件夹中。")
                        .font(.footnote).foregroundStyle(.secondary)
                    if let problem { Text(problem).foregroundStyle(.red) }
                }
            }
            .studyForm().navigationTitle("接力阅读").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完成") { dismiss() } } }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
                do {
                    let url = try result.get()
                    guard url.startAccessingSecurityScopedResource() else { throw StudyError("无法访问此文件夹。") }
                    defer { url.stopAccessingSecurityScopedResource() }
                    bookmark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
                    problem = nil
                } catch { problem = error.localizedDescription }
            }
        }
    }
}
