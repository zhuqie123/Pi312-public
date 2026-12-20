import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif

// The shared folder contains only position records, never Article objects.
struct ReadingProgress: Codable, Equatable {
    let version: Int
    let key: String
    let offset: Int
    let time: Int64

    static var now: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    static func valid(_ data: Data, key: String, body: String, now: Int64 = now) -> ReadingProgress? {
        guard data.count <= 512, let value = try? JSONDecoder().decode(Self.self, from: data),
              value.version == 1, value.key == key, value.time > 0, value.time <= now + 300_000,
              value.offset >= 0, value.offset < body.utf16.count else { return nil }
        let index = body.utf16.index(body.utf16.startIndex, offsetBy: value.offset)
        guard String.Index(index, within: body) != nil else { return nil }
        return value
    }

    #if canImport(CryptoKit)
    static func fingerprint(_ body: String) -> String {
        SHA256.hash(data: Data(body.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    #endif
}

#if os(iOS) || os(macOS)
actor ProgressFolder {
    static let shared = ProgressFolder()

    func exchange(_ article: Article, bookmark: Data) throws -> ReadingProgress? {
        var stale = false
        let folder = try URL(resolvingBookmarkData: bookmark, options: [.withoutUI],
                             relativeTo: nil, bookmarkDataIsStale: &stale)
        guard !stale, folder.startAccessingSecurityScopedResource() else {
            throw StudyError("请重新选择进度文件夹。")
        }
        defer { folder.stopAccessingSecurityScopedResource() }
        return try reconcile(article, in: folder)
    }

    func reconcile(_ article: Article, in folder: URL) throws -> ReadingProgress? {
        let key = ReadingProgress.fingerprint(article.body)
        let own = folder.appendingPathComponent(key + ".ios.json")
        let other = folder.appendingPathComponent(key + ".desktop.json")
        let coordinator = NSFileCoordinator()
        func read(_ path: URL) throws -> ReadingProgress? {
            let files = FileManager.default
            let placeholder = folder.appendingPathComponent("." + path.lastPathComponent + ".icloud")
            if files.fileExists(atPath: placeholder.path) {
                try files.startDownloadingUbiquitousItem(at: path)
            } else if !files.fileExists(atPath: path.path) { return nil }
            var error: NSError?
            var data: Data?
            coordinator.coordinate(readingItemAt: path, options: .withoutChanges, error: &error) { url in
                guard let info = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]),
                      info.isRegularFile == true, info.isSymbolicLink != true, (info.fileSize ?? 513) <= 512 else { return }
                data = try? Data(contentsOf: url)
            }
            if let error { throw error }
            guard let data, let mark = ReadingProgress.valid(data, key: key, body: article.body) else {
                throw StudyError("共享进度无效，已保留本机位置。")
            }
            return mark
        }
        let newest = try [read(own), read(other)].compactMap { $0 }.max { $0.time < $1.time }
        if let newest, newest.time > (article.positionTime ?? 0) { return newest }
        guard let offset = article.readingOffset, let time = article.positionTime,
              time > (newest?.time ?? 0) else { return nil }
        let record = ReadingProgress(version: 1, key: key, offset: offset, time: time)
        let data = try JSONEncoder().encode(record)
        guard ReadingProgress.valid(data, key: key, body: article.body) != nil else { return nil }
        var error: NSError?
        var writeError: Error?
        coordinator.coordinate(writingItemAt: own, options: .forReplacing, error: &error) { url in
            do { try data.write(to: url, options: .atomic) } catch { writeError = error }
        }
        if let error { throw error }
        if let writeError { throw writeError }
        return nil
    }
}
#endif
