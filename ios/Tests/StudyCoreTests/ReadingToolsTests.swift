import Foundation
import XCTest
@testable import StudyCore

final class ReadingToolsTests: XCTestCase {
    let body = "📚工作记忆\n加工信息"
    let key = "3563a00e3a16ef41b8874fef6c76411a26d0fca6a38a7b68ce4b93190969d286"

    func testSearchWithUTF16AndLimits() throws {
        let item = Article(title: "书", body: body + "\n记忆 Memory")
        let found = item.matches(" 记忆 ")
        XCTAssertEqual(found.map(\.start), [4, 12])
        XCTAssertEqual(item.matches("memory").first?.text(in: item.body), "Memory")
        XCTAssertEqual(item.matches("记忆", limit: 1).count, 1)
        XCTAssertTrue(item.matches("  ").isEmpty)
    }

    func testDraftRecoveryAndPrivacy() throws {
        var item = Article(title: "书", body: body)
        let span = item.matches("记忆")[0]
        item.rememberDraft("未发的选段问题", for: span)
        item.rememberDraft("未发的整篇问题", for: nil)
        let stored = try JSONDecoder().decode(Article.self, from: JSONEncoder().encode(item))
        XCTAssertEqual(stored.draft(for: span), "未发的选段问题")
        XCTAssertEqual(stored.draft(for: nil), "未发的整篇问题")
        item.rememberDraft("", for: span)
        XCTAssertEqual(item.draft(for: span), "")
        XCTAssertFalse(try TutorPrompt(article: item, selection: nil, question: "讲讲").payload.contains("未发"))
        XCTAssertFalse(String(decoding: try ReadingFile.export(item), as: UTF8.self).contains("未发"))
    }

    func testProgressValidatesTimeVersionAndCharacterBoundaries() throws {
        func check(_ offset: Int, time: Int64 = 120, version: Int = 1, fingerprint: String? = nil) throws -> Bool {
            let value = ReadingProgress(version: version, key: fingerprint ?? key, offset: offset, time: time)
            return ReadingProgress.valid(try JSONEncoder().encode(value), key: key, body: body, now: 200) != nil
        }
        XCTAssertTrue(try check(2))
        XCTAssertTrue(try check(0))
        for offset in [-1, 1, body.utf16.count, Int.max] { XCTAssertFalse(try check(offset)) }
        XCTAssertFalse(try check(2, time: 500000))
        XCTAssertFalse(try check(2, version: 2))
        XCTAssertFalse(try check(2, fingerprint: "other"))
    }

    #if os(macOS)
    func testDesktopRoundTripAndNewerPositionWins() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        var item = Article(title: "不共享标题", body: body)
        let folder = ProgressFolder()
        XCTAssertEqual(ReadingProgress.fingerprint(body), key)
        let desktop = dir.appendingPathComponent(key + ".desktop.json")
        let ios = dir.appendingPathComponent(key + ".ios.json")
        try Data("{\"version\":1,\"key\":\"\(key)\",\"offset\":2,\"time\":100}".utf8).write(to: desktop)
        let remote = try await folder.reconcile(item, in: dir)
        XCTAssertEqual(remote?.offset, 2)
        item.readingOffset = 4
        item.positionTime = 200
        let updated = try await folder.reconcile(item, in: dir)
        XCTAssertNil(updated)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: ios)) as? [String: Any])
        XCTAssertEqual(Set(json.keys), ["version", "key", "offset", "time"])
        XCTAssertEqual(json["offset"] as? Int, 4)
        item.readingOffset = 0
        item.positionTime = 50
        let newPosition = try await folder.reconcile(item, in: dir)
        XCTAssertEqual(newPosition?.offset, 4)
        let other = try await folder.reconcile(Article(title: item.title, body: body + "!"), in: dir)
        XCTAssertNil(other)
    }
    #endif
}
