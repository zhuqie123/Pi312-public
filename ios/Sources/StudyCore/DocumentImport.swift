import Foundation

extension Article {
    func pages(for passage: Passage) -> String? {
        guard let starts = pdfPageStarts, let first = starts.lastIndex(where: { $0 <= passage.start }),
              let last = starts.lastIndex(where: { $0 < passage.start + passage.length }) else { return nil }
        return first == last ? "第 \(first + 1) 页" : "第 \(first + 1)–\(last + 1) 页"
    }
}

extension ReadingFile {
    static func readPages(name: String, count: Int, text: (Int) -> String?) throws -> Article {
        guard (1...1000).contains(count) else { throw StudyError("请选择 1 至 1000 页的 PDF。") }
        var body = ""
        var starts: [Int] = []
        var blank = 0
        var length = 0
        for index in 0..<count {
            try Task.checkCancellation()
            let page = text(index)?.trimmed ?? ""
            if page.isEmpty { blank += 1 }
            let header = "第 \(index + 1) 页\n"
            let section = header + (page.isEmpty ? "（本页未提取到文字）" : page) + "\n\n"
            starts.append(length)
            length += section.utf16.count
            guard length <= 500_000 else { throw StudyError("PDF 正文过长，请按章节拆分。") }
            body += section
        }
        guard blank < count else { throw StudyError("这份 PDF 没有可提取的文字，扫描件请先识别文字。") }
        let detail = blank == 0 ? "" : " · \(blank) 页无文字"
        var article = try create(title: name, body: body.trimmed, source: "PDF · \(count) 页" + detail)
        article.pdfPageStarts = starts
        return article
    }
}

#if canImport(PDFKit)
import PDFKit

extension ReadingFile {
    // Keep file coordination and PDF text extraction off the main actor.
    static func load(_ url: URL) async throws -> Article {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let name = url.deletingPathExtension().lastPathComponent
        if url.pathExtension.lowercased() == "pdf" {
            guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 50_000_000 else {
                throw StudyError("请选择不超过 50 MB 的 PDF。")
            }
            guard let pdf = PDFDocument(url: url), !pdf.isLocked else { throw StudyError("PDF 无法读取，请检查文件或先解锁。") }
            return try readPages(name: name, count: pdf.pageCount) { index in
                autoreleasepool { pdf.page(at: index)?.string }
            }
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: byteLimit + 1) ?? Data()
        return try read(data, name: name, ext: url.pathExtension)
    }
}
#endif
