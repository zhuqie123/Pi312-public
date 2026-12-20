import SwiftUI

struct StoreUpdates: View {
    @State private var checking = false
    @State private var status = ""
    @State private var destination: URL?

    private let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"

    var body: some View {
        Section("版本与更新") {
            LabeledContent("研pi", value: version)
            if let destination {
                Link("在 App Store 更新", destination: destination)
            } else {
                Button(checking ? "正在检查…" : "检查 App Store 更新") {
                    Task { await check() }
                }.disabled(checking)
            }
            if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(.secondary) }
        }
    }

    @MainActor private func check() async {
        struct Result: Decodable {
            let bundleId: String
            let version: String
            let trackId: Int
        }
        struct Lookup: Decodable { let results: [Result] }
        guard let id = Bundle.main.bundleIdentifier,
              var url = URLComponents(string: "https://itunes.apple.com/lookup") else { return }
        url.queryItems = [URLQueryItem(name: "bundleId", value: id),
                          URLQueryItem(name: "country", value: Locale.current.region?.identifier ?? "CN")]
        guard let endpoint = url.url else { return }
        checking = true
        defer { checking = false }
        do {
            let (data, response) = try await URLSession.shared.data(for: URLRequest(url: endpoint, timeoutInterval: 12))
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            let lookup = try JSONDecoder().decode(Lookup.self, from: data)
            guard let item = lookup.results.first(where: { $0.bundleId == id && $0.trackId > 0 }) else {
                status = "当前地区尚无正式版本。内测版请在 TestFlight 查看更新。"
                return
            }
            if item.version.compare(version, options: .numeric) == .orderedDescending {
                destination = URL(string: "https://apps.apple.com/app/id\(item.trackId)")
                status = "可更新至 \(item.version)"
            } else { status = "暂无更高版本。" }
        } catch { status = "暂时无法查询 App Store，请稍后重试。" }
    }
}
