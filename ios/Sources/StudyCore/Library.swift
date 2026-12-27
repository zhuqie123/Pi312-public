import Foundation

struct StudyError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

// UTF-16 positions also work with UITextView and the desktop reader's DOM ranges.
struct Passage: Codable, Equatable, Hashable {
    let start: Int
    let length: Int

    init(_ range: NSRange) {
        start = range.location
        length = range.length
    }

    var range: NSRange { NSRange(location: start, length: length) }

    func text(in body: String) -> String? {
        // Require exact character boundaries. A bridged NSRange may snap to an
        // adjacent character when a stored UTF-16 offset bisects an emoji.
        let units = body.utf16
        guard start >= 0, length > 0, length <= units.count, start <= units.count - length else { return nil }
        let from = units.index(units.startIndex, offsetBy: start)
        let to = units.index(from, offsetBy: length)
        guard let lower = String.Index(from, within: body),
              let upper = String.Index(to, within: body) else { return nil }
        return String(body[lower..<upper])
    }
}

enum RecallRating: String {
    case again = "没想起"
    case partial = "有点模糊"
    case independent = "独立想起"
}

struct ReviewCard: Codable, Identifiable {
    var id = UUID()
    let prompt: String
    let passage: Passage
    var due = Date()
    var interval = 0

    // Optional so cards saved before short retries were introduced still decode.
    var retryPending: Bool?

    func nextInterval(_ rating: RecallRating) -> Int {
        if rating == .again && retryPending != true { return 0 }
        guard rating == .independent, retryPending != true else { return 1 }
        return [1, 3, 7, 14, 30].first { $0 > interval } ?? 30
    }

    mutating func review(_ rating: RecallRating, now: Date = Date(), calendar: Calendar = .current) {
        let days = nextInterval(rating)
        // A same-session retry cannot advance to a longer interval.
        interval = rating == .independent && retryPending != true ? days : 0
        retryPending = days == 0
        due = days == 0 ? now.addingTimeInterval(600) :
            calendar.date(byAdding: .day, value: days, to: calendar.startOfDay(for: now)) ?? now
    }
}

struct Article: Codable, Identifiable {
    var id = UUID()
    let title: String
    let body: String
    var source: String = "摘录"
    var updated = Date()
    var bookmark: Passage?
    var drafts: [QuestionDraft]?
    var readingOffset: Int?
    var positionTime: Int64?
    var pdfPageStarts: [Int]?
    var turns: [Exchange] = []
    var cards: [ReviewCard] = []

    static let example = Article(
        title: "负强化为什么不是惩罚？",
        body: """
        上车后，提示音一直响。系好安全带，声音停了。后来，你一坐进车就会主动系上安全带。

        判断强化还是惩罚，先看行为的频率。系安全带的次数增加了，所以这是强化。接着看刺激的变化。让人不舒服的提示音消失了，所以是负强化。

        如果换一个情境呢？

        自习时手机一响就被扣掉积分。后来你在自习时查看手机的次数减少了。这里同样有东西被拿走，但目标行为减少了，属于负惩罚。

        容易混淆的是，“负”指撤去刺激，“强化”指行为增加。判断时先明确要观察的是谁的哪一种行为。
        """, source: "研pi · 示例"
    )
}

enum ReadingFile {
    static let separator = "<!-- shiye:annotations -->"
    static let byteLimit = 5_000_000
    private static let noteHeading = #"(?m)^##[ \t]+(?:我的笔记与口诀|个人笔记|个人口诀|我的标注|我的个人理解与口诀|我的理解与口诀)[ \t]*$"#

    static func create(title: String, body: String, source: String = "摘录") throws -> Article {
        guard !body.trimmed.isEmpty else { throw StudyError("缺少正文，请粘贴文字后再保存。") }
        guard body.utf16.count <= 500_000 else { throw StudyError("正文过长，请拆成几篇再导入。") }
        guard !body.contains(separator), body.range(of: noteHeading, options: .regularExpression) == nil else {
            throw StudyError("检测到个人笔记或标注，请只粘贴正文。")
        }
        let name = title.trimmed.isEmpty ? String(body.trimmed.prefix(28)) : title.trimmed
        return Article(title: String(name.components(separatedBy: .newlines).joined(separator: " ").trimmed.prefix(500)),
                       body: body, source: String(source.prefix(64)))
    }

    static func read(_ data: Data, name: String, ext: String) throws -> Article {
        guard data.count <= byteLimit, var text = String(data: data, encoding: .utf8) else {
            throw StudyError("请选择不超过 5 MB 的 UTF-8 文本。")
        }
        if text.first == "\u{feff}" { text.removeFirst() }
        text = text.replacingOccurrences(of: "\r\n", with: "\n")
        if ext.lowercased() == "json" {
            guard let json = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any] else {
                throw StudyError("请选择拾页剪藏 JSON。")
            }
            let record = (json["record"] as? [String: Any]) ?? json
            guard let title = record["title"] as? String, let body = record["body"] as? String else {
                throw StudyError("请选择拾页剪藏 JSON。")
            }
            return try create(title: title, body: body.replacingOccurrences(of: "\r\n", with: "\n"),
                              source: record["platform"] as? String ?? "拾页剪藏")
        }
        var title = name
        var isShiye = false
        if text.hasPrefix("---\n") {
            guard let end = text.dropFirst(4).range(of: "\n---\n") else { throw StudyError("文件头不完整，请核对原文件。") }
            let header = text[..<end.lowerBound].split(separator: "\n")
            func value(_ key: String) -> String? {
                guard let line = header.first(where: { $0.hasPrefix(key + ":") }) else { return nil }
                let raw = String(line.dropFirst(key.count + 1)).trimmed
                return (try? JSONDecoder().decode(String.self, from: Data(raw.utf8))) ?? raw
            }
            title = value("title") ?? title
            isShiye = value("type") == "shiye"
            text = String(text[end.upperBound...])
        }
        if let delimiter = text.range(of: separator) {
            text = String(text[..<delimiter.lowerBound])
            if text.hasSuffix("\n\n") { text.removeLast(2) }
        } else if isShiye {
            throw StudyError("拾页文件缺少标注分隔符，已暂停导入。")
        }
        // The desktop knowledge base reserves these sections for private notes.
        if let cut = text.range(of: noteHeading, options: .regularExpression) {
            text = String(text[..<cut.lowerBound])
        }
        return try create(title: title, body: text, source: isShiye ? "桌面拾页" : ext.uppercased())
    }

    static func export(_ article: Article) throws -> Data {
        func quoted(_ string: String) throws -> String {
            String(decoding: try JSONEncoder().encode(string), as: UTF8.self)
        }
        let raw = """
        ---
        type: "shiye"
        id: "\(article.id.uuidString.lowercased())"
        title: \(try quoted(article.title))
        platform: "研pi iOS"
        ---
        \(article.body)

        \(separator)
        ## 我的标注

        """
        return Data(raw.utf8)
    }
}

struct ArticleStore {
    let directory: URL
    private func url(_ id: UUID) -> URL { directory.appendingPathComponent(id.uuidString + ".json") }

    func load() throws -> (articles: [Article], unreadable: Int) {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        var articles: [Article] = []
        var unreadable = 0
        for path in files where path.pathExtension == "json" {
            guard let data = try? Data(contentsOf: path),
                  let item = try? JSONDecoder().decode(Article.self, from: data),
                  path.lastPathComponent == url(item.id).lastPathComponent else {
                unreadable += 1
                continue
            }
            articles.append(item)
        }
        return (articles.sorted { $0.updated > $1.updated }, unreadable)
    }

    // A review changes the card, not the student's last reading position or shelf order.
    func review(_ id: UUID, in article: Article, rating: RecallRating, now: Date = Date()) throws -> Article {
        guard let index = article.cards.firstIndex(where: { $0.id == id }), article.cards[index].due <= now else {
            return article
        }
        var copy = article
        copy.cards[index].review(rating, now: now)
        try save(copy)
        return copy
    }

    func save(_ article: Article) throws {
        let data = try JSONEncoder().encode(article)
        #if os(iOS)
        try data.write(to: url(article.id), options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: url(article.id), options: .atomic)
        #endif
    }

    func delete(_ id: UUID) throws { try FileManager.default.removeItem(at: url(id)) }
}
