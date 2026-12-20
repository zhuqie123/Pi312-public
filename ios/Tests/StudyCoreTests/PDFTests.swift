import Foundation
import XCTest
@testable import StudyCore

final class PDFTests: XCTestCase {
    func testPDFKeepsOriginalPageNumbersAcrossBlankPages() throws {
        let item = try ReadingFile.readPages(name: "教材", count: 3) { ["📓前言", nil, "负强化"][$0] }
        let range = Passage((item.body as NSString).range(of: "负强化"))
        XCTAssertEqual(item.pages(for: range), "第 3 页")
        XCTAssertEqual(range.text(in: item.body), "负强化")
        let prompt = try TutorPrompt(article: item, selection: range, question: "解释")
        XCTAssertTrue(prompt.payload.contains("第 3 页"))
        XCTAssertFalse(prompt.payload.contains("前言"))
        let all = Passage(NSRange(location: 0, length: item.body.utf16.count))
        XCTAssertEqual(item.pages(for: all), "第 1–3 页")
        XCTAssertThrowsError(try ReadingFile.readPages(name: "扫描件", count: 2) { _ in nil })
        XCTAssertThrowsError(try ReadingFile.readPages(name: "过长", count: 1001) { _ in "x" })
    }
}

#if canImport(PDFKit)
import CoreGraphics
import CoreText
import PDFKit

extension PDFTests {
    func testRealPDFKitImport() async throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".pdf")
        defer { try? FileManager.default.removeItem(at: file) }
        var bounds = CGRect(x: 0, y: 0, width: 500, height: 500)
        let context = try XCTUnwrap(CGContext(file as CFURL, mediaBox: &bounds, nil))
        for word in ["Reading", "Reinforcement"] {
            context.beginPDFPage(nil)
            let font = CTFontCreateWithName("Helvetica" as CFString, 16, nil)
            let text = NSAttributedString(string: word, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font])
            context.textPosition = CGPoint(x: 40, y: 300)
            CTLineDraw(CTLineCreateWithAttributedString(text), context)
            context.endPDFPage()
        }
        context.closePDF()
        let item = try await ReadingFile.load(file)
        let range = Passage((item.body as NSString).range(of: "Reinforcement"))
        XCTAssertEqual(range.text(in: item.body), "Reinforcement")
        XCTAssertEqual(item.pages(for: range), "第 2 页")
    }
}
#endif
