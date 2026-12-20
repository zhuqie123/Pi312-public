import SwiftUI
import UniformTypeIdentifiers

struct LibraryView: View {
    @EnvironmentObject var shelf: Shelf
    @State private var path = [UUID]()
    @State private var search = ""
    @State private var settings = false
    @State private var progressSettings = false
    @State private var editor = false
    @State private var importing = false
    @State private var loading = false
    @State private var removing: Article?

    private var filtered: [Article] {
        guard !search.trimmed.isEmpty else { return shelf.items }
        return shelf.items.filter { $0.title.localizedCaseInsensitiveContains(search.trimmed) ||
            $0.body.localizedCaseInsensitiveContains(search.trimmed) }
    }

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if let recent = filtered.first, search.isEmpty {
                    Section {
                        Button { path.append(recent.id) } label: {
                            Cover(item: recent)
                        }
                        .buttonStyle(.plain)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    }
                }
                if !filtered.isEmpty {
                    Section(search.isEmpty ? "全部资料 · \(filtered.count)" : "搜索结果 · \(filtered.count)") {
                        ForEach(filtered) { item in
                            NavigationLink(value: item.id) {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(item.title).font(.headline).lineLimit(2)
                                    Text(String(item.body.prefix(180)).trimmed).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                                    Text("\(item.source)   ·   \(item.cards.count) 张复习卡")
                                        .font(.caption).foregroundStyle(Color.pine)
                                }.padding(.vertical, 7)
                            }
                            .swipeActions(allowsFullSwipe: false) {
                                Button("删除", role: .destructive) { removing = item }
                            }
                        }
                    }
                }
            }
            .background(Color.paper)
            .scrollContentBackground(.hidden)
            .overlay {
                if loading {
                    ProgressView("正在读取资料…").padding(20).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                } else if filtered.isEmpty {
                    if search.isEmpty {
                        ContentUnavailableView {
                            Label("还没有资料", systemImage: "text.book.closed")
                        } description: { Text("粘贴正文，或点右上角加号导入拾页文件。") } actions: { Button("新建摘录") { editor = true } }
                    } else { ContentUnavailableView.search(text: search) }
                }
            }
            .searchable(text: $search, prompt: "查找标题或正文")
            .navigationTitle("拾页")
            .navigationDestination(for: UUID.self) { id in ReaderView(id: id) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("模型设置", systemImage: "gearshape") { settings = true }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("接力阅读", systemImage: "icloud") { progressSettings = true }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("新建摘录", systemImage: "square.and.pencil") { editor = true }
                        Button("从文件导入", systemImage: "folder") { importing = true }
                    } label: { Image(systemName: "plus.circle.fill").font(.title2).accessibilityLabel("添加资料") }.disabled(loading)
                }
            }
            .sheet(isPresented: $progressSettings) { ProgressSettings() }
            .sheet(isPresented: $settings) { SettingsView() }
            .sheet(isPresented: $editor) { NewExcerpt { id in path.append(id) } }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.plainText, .json, .markdownFile, .pdf]) { result in
                loading = true
                Task { @MainActor in
                    defer { loading = false }
                    do {
                        let item = try await ReadingFile.load(result.get())
                        try shelf.save(item)
                        path.append(item.id)
                    } catch { shelf.warning = error.localizedDescription }
                }
            }
            .alert("删除资料？", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), presenting: removing) { item in
                Button("取消", role: .cancel) {}
                Button("删除", role: .destructive) { shelf.delete(item) }
            } message: { _ in Text("本机的正文、问答和关联复习卡也会删除。") }
        }
    }
}

private struct Cover: View {
    let item: Article
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Label(item.turns.isEmpty && item.bookmark == nil && item.readingOffset == nil ? "最近阅读" : "继续研读", systemImage: "bookmark.fill")
                .font(.subheadline.weight(.medium)).foregroundStyle(Color(red: 0.95, green: 0.84, blue: 0.61))
            Text(item.title).font(.system(.title2, design: .serif, weight: .semibold)).lineLimit(3)
            HStack {
                if let offset = item.readingOffset, offset > 0 {
                    Text("读到约 \(min(99, offset * 100 / max(1, item.body.utf16.count)))%")
                } else {
                    Text(item.turns.isEmpty ? "开始阅读" : "\(item.turns.count) 轮问答")
                }
                if item.drafts?.isEmpty == false { Text("有草稿") }
                Spacer()
                Image(systemName: "arrow.up.right")
            }.font(.subheadline)
        }
        .padding(22).foregroundStyle(.white)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            ZStack(alignment: .bottomTrailing) {
                LinearGradient(colors: [Color(red: 0.04, green: 0.22, blue: 0.22), Color(red: 0.09, green: 0.37, blue: 0.34)], startPoint: .topLeading, endPoint: .bottomTrailing)
                ForEach(0..<6) { n in
                    RoundedRectangle(cornerRadius: 22)
                        .stroke(.white.opacity(0.10), lineWidth: 1)
                        .frame(width: 122, height: 160)
                        .rotationEffect(.degrees(Double(n * 7) + 22))
                        .offset(x: CGFloat(42 - n * 7), y: 62)
                }
            }.clipShape(RoundedRectangle(cornerRadius: 20))
        }
    }
}

private struct NewExcerpt: View {
    @EnvironmentObject var shelf: Shelf
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var text = ""
    @State private var error: String?
    let opened: (UUID) -> Void

    var body: some View {
        NavigationStack {
            Form {
                TextField("标题（可选）", text: $title)
                Section("正文") { TextEditor(text: $text).frame(minHeight: 240) }
                if let error { Text(error).foregroundStyle(.red) }
            }
            .navigationTitle("新建摘录").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        do {
                            let item = try ReadingFile.create(title: title, body: text)
                            try shelf.save(item)
                            dismiss()
                            opened(item.id)
                        } catch { self.error = error.localizedDescription }
                    }.disabled(text.trimmed.isEmpty)
                }
            }
            .interactiveDismissDisabled(!text.isEmpty)
        }
    }
}

extension UTType {
    static var markdownFile: UTType { UTType(filenameExtension: "md") ?? .plainText }
}

struct MarkdownFile: FileDocument {
    static var readableContentTypes: [UTType] { [.markdownFile] }
    let article: Article
    init(_ article: Article) { self.article = article }
    init(configuration: ReadConfiguration) throws { throw CocoaError(.fileReadUnsupportedScheme) }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: try ReadingFile.export(article))
    }
}
