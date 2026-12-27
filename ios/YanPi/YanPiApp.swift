import SwiftUI
import Security

@main
struct YanPiApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var shelf = Shelf()
    @AppStorage("lastTab") private var lastTab = "library"

    var body: some Scene {
        WindowGroup {
            TabView(selection: $lastTab) {
                LibraryView()
                    .tabItem { Label("拾页", systemImage: "book") }.tag("library")
                ReviewView()
                    .tabItem { Label("抽背", systemImage: "rectangle.stack") }
                    .badge(shelf.due.count).tag("review")
                InterviewView()
                    .tabItem { Label("复试", systemImage: "mic") }.tag("interview")
            }
            .tint(.studyBlue)
            .environmentObject(shelf)
            .task(id: shelf.nextRetry) {
                guard let next = shelf.nextRetry else { return }
                do {
                    try await Task.sleep(for: .seconds(max(0, next.timeIntervalSinceNow) + 0.1))
                    shelf.today = Date()
                } catch { return }
            }
            .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged)) { _ in shelf.today = Date() }
            .onChange(of: scenePhase) { _, phase in if phase == .active { shelf.today = Date() } }
            .alert("本机资料", isPresented: Binding(get: { shelf.warning != nil }, set: { if !$0 { shelf.warning = nil } })) {
                Button("知道了") { shelf.warning = nil }
            } message: { Text(shelf.warning ?? "") }
        }
    }
}

struct DueCard: Identifiable {
    let article: Article
    let card: ReviewCard
    var id: UUID { card.id }
}

@MainActor final class Shelf: ObservableObject {
    @Published private(set) var items: [Article] = []
    @Published var warning: String?
    @Published var today = Date()
    private let store: ArticleStore

    init() {
        let directory = URL.applicationSupportDirectory.appending(path: "Readings", directoryHint: .isDirectory)
        store = ArticleStore(directory: directory)
        do {
            let first = !FileManager.default.fileExists(atPath: directory.path)
            let result = try store.load()
            items = result.articles
            if result.unreadable > 0 { warning = "有 \(result.unreadable) 份资料暂时无法读取，已保留原文件。" }
            if first { try save(Article.example) }
        } catch { warning = error.localizedDescription }
    }

    var due: [DueCard] {
        items.flatMap { item in
            item.cards.filter { $0.due <= today }.map { DueCard(article: item, card: $0) }
        }.sorted { $0.card.due < $1.card.due }
    }

    func find(_ id: UUID) -> Article? { items.first { $0.id == id } }

    var nextRetry: Date? {
        items.flatMap(\.cards).filter { $0.retryPending == true && $0.due > today }.map(\.due).min()
    }

    func review(_ current: DueCard, rating: RecallRating) throws {
        guard let i = items.firstIndex(where: { $0.id == current.article.id }) else { return }
        let revised = try store.review(current.id, in: items[i], rating: rating)
        items[i] = revised
        today = Date()
    }

    func save(_ item: Article) throws {
        var record = item
        record.updated = Date()
        try store.save(record)
        items.removeAll { $0.id == record.id }
        items.insert(record, at: 0)
        today = Date()
    }

    func update(_ id: UUID, _ change: (inout Article) -> Void) throws {
        guard var item = find(id) else { throw StudyError("资料已移除。") }
        change(&item)
        try save(item)
    }

    func delete(_ item: Article) {
        do {
            try store.delete(item.id)
            items.removeAll { $0.id == item.id }
        } catch { warning = error.localizedDescription }
    }
}

enum KeyStore {
    static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: Bundle.main.bundleIdentifier ?? "YanPi",
         kSecAttrAccount as String: "study-provider"]
    }

    static func read() throws -> Provider? {
        var q = query
        q[kSecReturnData as String] = true
        var value: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &value)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = value as? Data else { throw StudyError("无法读取钥匙串，请解锁设备。") }
        return try JSONDecoder().decode(Provider.self, from: data)
    }

    static func save(_ provider: Provider) throws {
        _ = try provider.validate()
        let attributes: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(provider),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(attributes) { _, next in next } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw StudyError("无法写入钥匙串。") }
    }

    static func clear() throws {
        let status = SecItemDelete(query as CFDictionary)
        if status != errSecSuccess && status != errSecItemNotFound { throw StudyError("无法清除密钥。") }
    }
}

struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var config = Provider()
    @State private var accessCode = ""
    @State private var stored = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("使用研pi接入码") {
                    SecureField("粘贴完整接入码", text: $accessCode)
                        .textContentType(.password)
                    if let service = try? Provider.invitation(accessCode) {
                        Text("提问和引用资料将经 \(service.endpoint) 发送给模型。")
                            .font(.footnote)
                        Button("信任该服务并保存") {
                            do { try KeyStore.save(service); dismiss() }
                            catch { self.error = error.localizedDescription }
                        }
                    } else if !accessCode.isEmpty {
                        Text("请核对接入码是否完整。").font(.footnote)
                    }
                }
                Section {
                    TextField("模型名称", text: $config.model)
                    SecureField("API Key", text: $config.key)
                        .textContentType(.password)
                } header: {
                    Text("对话模型")
                } footer: {
                    Text("密钥保存在本机钥匙串。提问时，标题、正文摘录、问题和同一选区最近两轮问答会发往所选服务，可能产生费用。")
                }
                Section {
                    TextField("完整 HTTPS 地址", text: $config.endpoint, axis: .vertical)
                        .keyboardType(.URL)
                        .onChange(of: config.endpoint) { _, _ in config.key = "" }
                } header: {
                    Text("兼容 OpenAI 的对话接口")
                } footer: { Text("更改地址后需重新输入密钥。") }
                if stored {
                    Button("移除本机配置", role: .destructive) {
                        do { try KeyStore.clear(); dismiss() } catch { self.error = error.localizedDescription }
                    }
                }
                StoreUpdates()
                if let error { Text(error).foregroundStyle(.red) }
            }
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .studyForm().navigationTitle("模型设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        do { try KeyStore.save(config); dismiss() }
                        catch { self.error = error.localizedDescription }
                    }
                    .disabled(!accessCode.isEmpty)
                }
            }
        }
    }

    init() {
        do {
            if let saved = try KeyStore.read() {
                _config = State(initialValue: saved)
                _stored = State(initialValue: true)
            }
        } catch { _error = State(initialValue: error.localizedDescription) }
    }
}
