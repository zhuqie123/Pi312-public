import Foundation
import XCTest
@testable import StudyCore

final class StudyCoreTests: XCTestCase {
    private let body = "📚工作记忆\n加工信息"
    private let span = Passage(NSRange(location: 2, length: 4))

    func testGatewayInvitation() throws {
        let token = "yp_" + String(repeating: "A", count: 43)
        let service = try Provider.invitation("YP1 https://ai.example.org " + token)
        let req = try service.chatRequest(system: "研pi", input: "问题", tokens: 650)
        XCTAssertEqual(req.url?.absoluteString, "https://ai.example.org/v1/chat/completions")
        XCTAssertEqual(req.value(forHTTPHeaderField: "Authorization"), "Bearer " + token)
        XCTAssertEqual(service.model, "yanpi")
        for invalid in ["http://example.org", "https://example.org@other.com", "https://example.org/path"] {
            XCTAssertThrowsError(try Provider.invitation("YP1 " + invalid + " " + token))
        }
        XCTAssertThrowsError(try Provider.invitation("YP1 https://example.org sk-personal"))
    }

    func testUTF16SelectionValidatesBothEnds() {
        XCTAssertEqual(span.text(in: body), "工作记忆")
        XCTAssertNil(Passage(NSRange(location: 0, length: 1)).text(in: "e\u{301}"))
        XCTAssertNil(Passage(NSRange(location: 0, length: 2)).text(in: "👩‍🎓"))
        for range in [NSRange(location: 1, length: 2), NSRange(location: 0, length: 1),
                      NSRange(location: 2, length: 0), NSRange(location: Int.max, length: 10)] {
            XCTAssertNil(Passage(range).text(in: body))
        }
    }

    func testShiyeWithBOMAndCRLFExcludesPrivateAnnotations() throws {
        let text = "\u{feff}---\ntype: \"shiye\"\ntitle: \"记忆\\\"测验\"\n---\n" + body +
            "\n\n<!-- shiye:annotations -->\n## 我的标注\n<!-- highlight 2 -->\n> 工作记忆\n私人标注"
        let data = Data(text.replacingOccurrences(of: "\n", with: "\r\n").utf8)
        let item = try ReadingFile.read(data, name: "文件名", ext: "md")
        XCTAssertEqual(item.title, "记忆\"测验")
        XCTAssertEqual(item.body, body)
        let request = try TutorPrompt(article: item, selection: nil, question: "举个例子")
        XCTAssertFalse(request.payload.contains("私人标注"))
        XCTAssertFalse(request.payload.contains("highlight"))
    }

    func testBrowserClipNestedAndFlat() throws {
        let record = ["title": "记忆", "body": "📚工作记忆\r\n加工信息", "platform": "zhihu"]
        let clip: [String: Any] = ["record": record, "notes": [["comment": "私人"]]]
        for doc in [clip, record as [String: Any]] {
            let item = try ReadingFile.read(JSONSerialization.data(withJSONObject: doc), name: "", ext: "JSON")
            XCTAssertEqual(item.body, body)
            XCTAssertEqual(item.source, "zhihu")
        }
    }

    func testNotesAndInvalidImports() throws {
        let notes = "要点\n## 个人笔记\n私人口诀"
        let item = try ReadingFile.read(Data(notes.utf8), name: "知识库", ext: "md")
        XCTAssertEqual(item.body.trimmed, "要点")
        XCTAssertThrowsError(try ReadingFile.create(title: "", body: notes))
        XCTAssertThrowsError(try ReadingFile.read(Data("---\ntype: shiye\n---\n缺分隔符".utf8), name: "", ext: "md"))
        XCTAssertThrowsError(try ReadingFile.read(Data("{}".utf8), name: "", ext: "json"))
        XCTAssertThrowsError(try ReadingFile.read(Data([255]), name: "", ext: "txt"))
        XCTAssertThrowsError(try ReadingFile.create(title: "", body: String(repeating: "📚", count: 250_001)))
        XCTAssertThrowsError(try ReadingFile.create(title: "", body: " \n"))
    }

    func testExportPreservesBodyNotChatOrCards() throws {
        var item = try ReadingFile.create(title: "A \"引号\" / B", body: "\n" + body + "\n")
        item.turns = [try TutorPrompt(article: item, selection: nil, question: "个人问题").exchange("个人回复")]
        item.cards = [ReviewCard(prompt: "个人卡片", passage: span)]
        let data = try ReadingFile.export(item)
        XCTAssertFalse(String(decoding: data, as: UTF8.self).contains("个人"))
        let copy = try ReadingFile.read(data, name: "", ext: "md")
        XCTAssertEqual(copy.title, item.title)
        XCTAssertEqual(copy.body, item.body)
        XCTAssertNotEqual(copy.id, item.id)
    }

    func testOnlyTwoContiguousTurnsInSameSelection() throws {
        var item = Article(title: "记忆", body: body)
        for index in 1...3 {
            let turn = try TutorPrompt(article: item, selection: span, question: "问题\(index)").exchange("回答\(index)[1]")
            item.turns.append(turn)
        }
        let q = try TutorPrompt(article: item, selection: span, question: "追问")
        for missing in ["加工信息", "问题1", "回答1", "[1]"] { XCTAssertFalse(q.payload.contains(missing)) }
        for present in ["工作记忆", "问题2", "回答3"] { XCTAssertTrue(q.payload.contains(present)) }
        let other = try TutorPrompt(article: item, selection: nil, question: "看全文")
        XCTAssertFalse(other.payload.contains("回答3"))
        item.turns.append(other.exchange("全文回答"))
        let back = try TutorPrompt(article: item, selection: span, question: "再问")
        XCTAssertFalse(back.payload.contains("回答"))
    }

    func testClipsLongTextAndResolvesOnlyValidCitations() throws {
        let item = Article(title: "书", body: String(repeating: "甲📚", count: 3000) + "刻意练习")
        let prompt = try TutorPrompt(article: item, selection: nil, question: "什么是刻意练习")
        XCTAssertLessThanOrEqual(prompt.evidence.reduce(0) { $0 + $1.length }, 1800)
        XCTAssertTrue(prompt.payload.contains("刻意练习"))
        let answer = prompt.exchange("出处[3][0][99][3]")
        XCTAssertEqual(answer.citations, [2])
        let cited = answer.evidence[2]
        XCTAssertTrue(try XCTUnwrap(cited.text(in: item.body)).contains("刻意练习"))
        var follow = item
        follow.turns = [answer]
        let next = try TutorPrompt(article: follow, selection: nil, question: "再举例呢")
        XCTAssertTrue(next.evidence.contains(cited))
        XCTAssertThrowsError(try TutorPrompt(article: item, selection: Passage(NSRange(location: 0, length: 6001)), question: "？"))
        XCTAssertThrowsError(try TutorPrompt(article: item, selection: nil, question: " "))
    }

    func testStoredProgressAndUnreadableFilesAreKeptSeparate() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = ArticleStore(directory: dir)
        XCTAssertTrue(try store.load().articles.isEmpty)
        var item = Article(title: "记忆", body: body)
        item.bookmark = span
        item.readingOffset = 7
        item.turns = [try TutorPrompt(article: item, selection: span, question: "举例").exchange("例[1]")]
        item.cards = [ReviewCard(prompt: "名称", passage: span)]
        try store.save(item)
        let broken = dir.appendingPathComponent("broken.json")
        try Data("bad".utf8).write(to: broken)
        let result = try store.load()
        XCTAssertEqual(result.unreadable, 1)
        let restored = try XCTUnwrap(result.articles.first)
        XCTAssertEqual(restored.bookmark, span)
        XCTAssertEqual(restored.readingOffset, 7)
        XCTAssertEqual(restored.turns.first?.citations, [0])
        XCTAssertEqual(restored.cards.first?.passage, span)
        try store.delete(item.id)
        XCTAssertTrue(try store.load().articles.isEmpty)
        XCTAssertEqual(try String(contentsOf: broken, encoding: .utf8), "bad")
    }

    func testReviewKeepsCurrentReadingOnTopAfterRestart() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = ArticleStore(directory: dir)
        _ = try store.load()
        let now = Date()
        let card = ReviewCard(prompt: "名称", passage: span, due: now, interval: 3)
        var old = Article(title: "上周的摘录", body: body, updated: now.addingTimeInterval(-3600))
        old.cards = [card]
        let current = Article(title: "今天的阅读", body: body, updated: now, readingOffset: 7)
        try store.save(old)
        try store.save(current)
        let revised = try store.review(card.id, in: old, rating: .independent, now: now)
        _ = try store.review(card.id, in: revised, rating: .independent, now: now)
        let articles = try store.load().articles
        XCTAssertEqual(articles.first?.id, current.id)
        XCTAssertEqual(articles.first?.readingOffset, 7)
        XCTAssertEqual(articles.last?.cards.first?.interval, card.nextInterval(.independent))
        XCTAssertEqual(articles.last?.cards.first?.interval, 7)
    }

    func testReviewStartsOnLocalDayAndResetsWhenMissed() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "Asia/Shanghai"))
        let now = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 3, day: 31, hour: 23)))
        var card = ReviewCard(prompt: "名称", passage: span)
        for days in [1, 3, 7, 14, 30, 30] {
            card.review(.independent, now: now, calendar: calendar)
            XCTAssertEqual(card.interval, days)
            XCTAssertEqual(calendar.component(.hour, from: card.due), 0)
        }
        card.review(.partial, now: now, calendar: calendar)
        XCTAssertEqual(card.due.timeIntervalSince(now), 3600)
        XCTAssertEqual(card.nextInterval(.independent), 1)
    }

    func testForgottenCardSurvivesRestartAndOnlyRetriesOnce() throws {
        let now = Date(timeIntervalSince1970: 1790000000)
        var card = ReviewCard(prompt: "条件", passage: span, interval: 14)
        let legacy = try JSONEncoder().encode(card)
        XCTAssertNil(try JSONDecoder().decode(ReviewCard.self, from: legacy).retryPending)
        card.review(.again, now: now)
        XCTAssertEqual(card.due.timeIntervalSince(now), 600)
        var restored = try JSONDecoder().decode(ReviewCard.self, from: JSONEncoder().encode(card))
        XCTAssertEqual(restored.nextInterval(.again), 1)
        restored.review(.independent, now: restored.due)
        XCTAssertEqual(restored.nextInterval(.independent), 1)
        XCTAssertEqual(restored.interval, 0)
    }

    func testRequestPrivacyAndTransport() throws {
        var provider = Provider()
        XCTAssertThrowsError(try provider.validate())
        provider.key = "local-test-value"
        let prompt = try TutorPrompt(article: Article(title: "记忆", body: body), selection: span, question: "举例")
        let request = try provider.request(prompt)
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer local-test-value")
        let json = String(decoding: try XCTUnwrap(request.httpBody), as: UTF8.self)
        XCTAssertTrue(json.contains("工作记忆"))
        XCTAssertFalse(json.contains("加工信息"))
        XCTAssertFalse(json.contains(provider.key))
        for url in ["http://example.org", "https://user@example.org", "https://example.org/?key=a"] {
            provider.endpoint = url
            XCTAssertThrowsError(try provider.validate())
        }
    }

    func testProviderResponsesAndRedactedErrors() throws {
        let data = Data(#"{"choices":[{"message":{"content":"  你好[1]  "}}]}"#.utf8)
        XCTAssertEqual(try Provider.decode(data, status: 200), "你好[1]")
        for status in [200, 302, 401, 403, 429, 503] {
            XCTAssertThrowsError(try Provider.decode(Data("sensitive".utf8), status: status)) { error in
                XCTAssertFalse(error.localizedDescription.contains("sensitive"))
            }
        }
    }
}
