import Foundation

struct QuestionDraft: Codable, Equatable {
    let scope: Passage?
    let question: String
}

extension Article {
    func draft(for scope: Passage?) -> String {
        drafts?.first { $0.scope == scope }?.question ?? ""
    }

    mutating func rememberDraft(_ question: String, for scope: Passage?) {
        var recent = (drafts ?? []).filter { $0.scope != scope }
        if !question.trimmed.isEmpty {
            recent.insert(QuestionDraft(scope: scope, question: question), at: 0)
        }
        drafts = Array(recent.prefix(5))
    }

    func matches(_ query: String, limit: Int = 300) -> [Passage] {
        let term = query.trimmed
        guard !term.isEmpty, term.utf16.count <= 256 else { return [] }
        let text = body as NSString
        var start = 0
        var result: [Passage] = []
        while start < text.length && result.count < limit && !Task.isCancelled {
            let hit = text.range(of: term, options: [.caseInsensitive, .widthInsensitive],
                                 range: NSRange(location: start, length: text.length - start))
            guard hit.location != NSNotFound, hit.length > 0 else { break }
            let span = Passage(hit)
            if span.text(in: body) != nil { result.append(span) }
            start = NSMaxRange(hit)
        }
        return result
    }
}
