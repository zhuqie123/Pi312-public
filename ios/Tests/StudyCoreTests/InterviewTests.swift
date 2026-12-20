import Foundation
import XCTest
@testable import StudyCore

final class InterviewTests: XCTestCase {
    func testQuestionBankAndMockOrder() throws {
        let bank = InterviewQuestion.bank
        XCTAssertEqual(bank.count, 20)
        XCTAssertEqual(Set(bank.map(\.text)).count, bank.count)
        for group in InterviewQuestion.groups {
            let questions = bank.filter { $0.group == group }
            XCTAssertEqual(questions.count, 4)
            XCTAssertTrue(questions.allSatisfy { !$0.followUp.isEmpty && $0.points.count == 3 })
        }
        let mock = try InterviewQuestion.draw(group: "模拟面试", focus: "发展心理学")
        XCTAssertEqual(mock.map(\.group), ["自我介绍", "专业问答", "英语口语"])
        XCTAssertTrue(mock[1].text.contains("发展心理学"))
        XCTAssertThrowsError(try InterviewQuestion.draw(group: "自拟题", focus: "", custom: "  "))
        XCTAssertThrowsError(try InterviewQuestion.draw(group: "未知", focus: ""))
    }

    func testOfflineInterviewAndSingleFollowUp() throws {
        var book = InterviewBook()
        try book.start("模拟面试")
        XCTAssertThrowsError(try book.start("英语口语"))
        XCTAssertThrowsError(try book.active?.submit())
        book.active?.draft = "我对发展心理学的兴趣从一次见习开始。"
        book.active?.elapsed = 73
        try book.active?.submit()
        XCTAssertThrowsError(try book.active?.submit())
        let follow = book.active?.review?.question.followUp
        XCTAssertNil(try book.finishQuestion(retry: true, follow: true))
        XCTAssertEqual(book.active?.current?.text, follow)
        XCTAssertEqual(book.active?.elapsed, 0)
        book.active?.draft = "我会补充观察记录。"
        try book.active?.submit()
        XCTAssertThrowsError(try book.finishQuestion(retry: false, follow: true))
        _ = try book.finishQuestion(retry: false, follow: false)
        for _ in 0..<2 {
            book.active?.draft = "本题作答"
            try book.active?.submit()
            _ = try book.finishQuestion(retry: false, follow: false)
        }
        XCTAssertNil(book.active)
        XCTAssertEqual(book.history.count, 1)
        XCTAssertEqual(book.history.first?.completed.count, 4)
        XCTAssertEqual(book.history.first?.retryQuestions().map(\.group), ["自我介绍"])
    }

    func testDraftReviewAndHistoryPersistence() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = InterviewStore(url: dir.appendingPathComponent("practice.json"))
        var book = try store.load()
        try book.start("自拟题", custom: "谈谈你的实验设计")
        book.active?.draft = "学生的私密经历"
        try store.save(book)
        var copy = try store.load()
        XCTAssertEqual(copy.active?.draft, book.active?.draft)
        try copy.active?.submit()
        copy.active?.review?.retry = true
        try store.save(copy)
        XCTAssertTrue(try XCTUnwrap(store.load().active?.review?.retry))
        _ = try copy.finishQuestion(retry: true, follow: false)
        try store.save(copy)
        XCTAssertEqual(try store.load().history.first?.completed.first?.answer, "学生的私密经历")
        try Data("bad".utf8).write(to: store.url)
        XCTAssertThrowsError(try store.load())
    }

    func testFeedbackBoundaryAndParsing() throws {
        var book = InterviewBook()
        try book.start("模拟面试")
        book.active?.draft = "过往个人信息"
        try book.active?.submit()
        _ = try book.finishQuestion(retry: false, follow: false)
        book.active?.draft = "当前作答"
        try book.active?.submit()
        let result = try XCTUnwrap(book.active?.review)
        let request = try Provider(key: "test-key").interviewRequest(result, focus: "心理学")
        let body = String(decoding: try XCTUnwrap(request.httpBody), as: UTF8.self)
        XCTAssertTrue(body.contains("当前作答"))
        for hidden in ["过往个人信息", "test-key", result.question.followUp, "历史问答"] {
            XCTAssertFalse(body.contains(hidden))
        }
        let feedback = try InterviewFeedback.decode(#"{"keep":"对比充分","improve":"补充实例","followUp":"有反例吗？"}"#)
        book.active?.review?.feedback = feedback
        _ = try book.finishQuestion(retry: false, follow: true)
        XCTAssertEqual(book.active?.current?.text, "有反例吗？")
        XCTAssertThrowsError(try InterviewFeedback.decode("非结构化"))
        XCTAssertThrowsError(try InterviewFeedback.decode(#"{"keep":"","improve":"无","followUp":"问题"}"#))
    }
}
