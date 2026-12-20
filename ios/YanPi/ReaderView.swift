import SwiftUI
import UIKit

private struct Destination: Identifiable {
    var id = UUID()
    let passage: Passage?
    var makingCard = false
}

struct ReaderView: View {
    @EnvironmentObject var shelf: Shelf
    let id: UUID
    @State private var selection: Passage?
    @State private var destination: Destination?
    @State private var jump: Passage?
    @State private var exporting = false
    @State private var finding = false
    @State private var query = ""
    @State private var matches: [Passage] = []
    @State private var matchIndex = 0
    @State private var readingOffset: Int?
    @State private var restoredOffset: Int?
    @State private var progressNote: String?
    @AppStorage("progressFolder") private var folder = Data()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        if let item = shelf.find(id) {
            ReadingText(text: item.body, selection: $selection, jump: $jump,
                        initialOffset: item.readingOffset, position: $readingOffset, restore: $restoredOffset,
                        show: { destination = $0 })
                .background(Color.paper)
                .navigationTitle(item.title).navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("文内查找", systemImage: "magnifyingglass") { finding.toggle() }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Menu {
                            if !folder.isEmpty {
                                Button("检查阅读进度", systemImage: "arrow.triangle.2.circlepath") {
                                    Task { await syncProgress(item, manual: true) }
                                }
                            }
                            Button("导出拾页正文", systemImage: "square.and.arrow.up") { exporting = true }
                            if let bookmark = item.bookmark {
                                Button("回到上次摘录", systemImage: "bookmark") { jump = bookmark }
                            }
                            if let draft = item.drafts?.first {
                                Button("继续草稿", systemImage: "square.and.pencil") {
                                    destination = Destination(passage: draft.scope)
                                }
                            }
                            if let last = item.turns.last {
                                Button("接着上次提问", systemImage: "bubble.left.and.bubble.right") {
                                    destination = Destination(passage: last.selection)
                                }
                            }
                        } label: { Image(systemName: "ellipsis.circle").accessibilityLabel("更多") }
                    }
                }
                .safeAreaInset(edge: .top, spacing: 0) {
                    if finding { searchBar(item) }
                }
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    VStack(spacing: 10) {
                        if let progressNote {
                            HStack {
                                Text(progressNote).font(.caption).foregroundStyle(.secondary)
                                Spacer()
                                Button("关闭", systemImage: "xmark") { self.progressNote = nil }.labelStyle(.iconOnly)
                            }
                        }
                        if let selection {
                            HStack {
                                Text("已选 \(selection.length) 字").font(.caption).foregroundStyle(.secondary)
                                Spacer()
                                Button("取消选择") { self.selection = nil }.font(.caption)
                            }
                        }
                        HStack {
                            if let selection {
                                Button("制卡", systemImage: "rectangle.stack.badge.plus") {
                                    destination = Destination(passage: selection, makingCard: true)
                                }
                            } else if let draft = item.drafts?.first {
                                Button("继续草稿", systemImage: "square.and.pencil") {
                                    destination = Destination(passage: draft.scope)
                                }
                            } else if let last = item.turns.last {
                                Button("接着问", systemImage: "clock.arrow.circlepath") {
                                    destination = Destination(passage: last.selection)
                                }
                            } else {
                                Text("长按划选正文").font(.subheadline).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button {
                                destination = Destination(passage: selection)
                            } label: {
                                Label(selection == nil ? "问整篇" : "只问选段", systemImage: "bubble.left.and.text.bubble.right")
                            }
                            .buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                        }
                    }
                    .padding(.horizontal, 20).padding(.vertical, 12).background(.regularMaterial)
                }
                .onAppear {
                    if jump == nil && item.readingOffset == nil && folder.isEmpty { jump = item.bookmark }
                    if shelf.items.first?.id != id {
                        do { try shelf.update(id) { _ in } } catch { shelf.warning = error.localizedDescription }
                    }
                }
                .task(id: folder) { await syncProgress(item) }
                .task(id: readingOffset) {
                    guard readingOffset != nil else { return }
                    try? await Task.sleep(for: .milliseconds(450))
                    if !Task.isCancelled { savePosition() }
                }
                .onDisappear { savePosition() }
                .onChange(of: scenePhase) { _, phase in if phase != .active { savePosition() } }
                .sheet(item: $destination) { request in
                    if request.makingCard, let span = request.passage {
                        MakeCard(item: item, span: span)
                    } else {
                        StudyChat(articleID: id, scope: request.passage) { target in
                            selection = nil
                            jump = target
                        }
                    }
                }
                .fileExporter(isPresented: $exporting, document: MarkdownFile(item), contentType: .markdownFile,
                              defaultFilename: "拾页-" + String(item.id.uuidString.prefix(8))) { result in
                    if case .failure(let error) = result { shelf.warning = error.localizedDescription }
                }
        }
    }

    private func searchBar(_ item: Article) -> some View {
        HStack(spacing: 12) {
            TextField("查找正文", text: $query).textFieldStyle(.roundedBorder)
                .submitLabel(.search)
                .onSubmit { if !matches.isEmpty { jump = matches[matchIndex] } }
            if !query.trimmed.isEmpty {
                Text(matches.isEmpty ? "无结果" : "\(matchIndex + 1)/\(matches.count)" + (matches.count == 300 ? "+" : ""))
                    .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            Group {
                Button("上一个", systemImage: "chevron.up") { moveMatch(-1) }
                Button("下一个", systemImage: "chevron.down") { moveMatch(1) }
            }.labelStyle(.iconOnly).disabled(matches.isEmpty)
            Button("完成") { finding = false }
        }
        .padding(.horizontal).padding(.vertical, 8).background(.regularMaterial)
        .task(id: query) {
            if let selection, matches.contains(selection) { self.selection = nil }
            matches = []
            matchIndex = 0
            guard !query.trimmed.isEmpty else { return }
            try? await Task.sleep(for: .milliseconds(180))
            guard !Task.isCancelled else { return }
            let term = query
            let found = await Task.detached(priority: .userInitiated) { item.matches(term) }.value
            guard !Task.isCancelled && term == query else { return }
            matches = found
            if let first = found.first { jump = first }
        }
    }

    private func moveMatch(_ step: Int) {
        guard !matches.isEmpty else { return }
        matchIndex = (matchIndex + step + matches.count) % matches.count
        jump = matches[matchIndex]
    }

    private func syncProgress(_ item: Article, manual: Bool = false, upload: Bool = false) async {
        let access = folder
        guard !access.isEmpty else { return }
        do {
            let remote = try await ProgressFolder.shared.exchange(item, bookmark: access)
            guard !Task.isCancelled, access == folder, let current = shelf.find(id),
                  current.positionTime == item.positionTime else { return }
            if let remote, !upload, manual || (selection == nil && readingOffset == nil) {
                try shelf.update(id) {
                    $0.readingOffset = remote.offset
                    $0.positionTime = remote.time
                }
                selection = nil
                restoredOffset = remote.offset
                progressNote = "已接续上次阅读位置"
            } else if manual { progressNote = "已检查，当前是最新进度" }
        } catch {
            if !Task.isCancelled && access == folder { progressNote = "进度同步暂不可用，已保留本机位置" }
        }
    }

    private func savePosition() {
        guard let readingOffset, let current = shelf.find(id), current.readingOffset != readingOffset else { return }
        do {
            try shelf.update(id) {
                $0.readingOffset = readingOffset
                $0.positionTime = ReadingProgress.now
            }
            progressNote = nil
            if !folder.isEmpty, let saved = shelf.find(id) {
                Task { await syncProgress(saved, upload: true) }
            }
        } catch { shelf.warning = error.localizedDescription }
    }
}

private struct ReadingText: UIViewRepresentable {
    let text: String
    @Binding var selection: Passage?
    @Binding var jump: Passage?
    let initialOffset: Int?
    @Binding var position: Int?
    @Binding var restore: Int?
    let show: (Destination) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.isEditable = false
        view.isSelectable = true
        view.backgroundColor = .clear
        view.adjustsFontForContentSizeCategory = true
        view.textContainerInset = UIEdgeInsets(top: 28, left: 19, bottom: 44, right: 19)
        let style = NSMutableParagraphStyle()
        style.lineSpacing = 7
        style.paragraphSpacing = 10
        view.attributedText = NSAttributedString(string: text, attributes: [
            .font: UIFont.preferredFont(forTextStyle: .body),
            .paragraphStyle: style, .foregroundColor: UIColor.label
        ])
        view.delegate = context.coordinator
        if let offset = initialOffset, offset > 0, offset <= text.utf16.count {
            DispatchQueue.main.async {
                guard jump == nil, let start = view.position(from: view.beginningOfDocument, offset: offset) else { return }
                view.layoutIfNeeded()
                let y = view.caretRect(for: start).minY - view.textContainerInset.top
                view.contentOffset.y = min(max(0, y), max(0, view.contentSize.height - view.bounds.height))
            }
        }
        return view
    }

    func updateUIView(_ view: UITextView, context: Context) {
        context.coordinator.parent = self
        if let offset = restore {
            DispatchQueue.main.async {
                guard restore == offset, let start = view.position(from: view.beginningOfDocument, offset: offset) else { return }
                restore = nil
                view.selectedRange = NSRange(location: offset, length: 0)
                view.layoutIfNeeded()
                let y = view.caretRect(for: start).minY - view.textContainerInset.top
                view.contentOffset.y = min(max(0, y), max(0, view.contentSize.height - view.bounds.height))
                position = offset
            }
        } else if let target = jump, target.text(in: text) != nil {
            DispatchQueue.main.async {
                guard jump == target else { return }
                jump = nil
                context.coordinator.mark(target, in: view)
                view.selectedRange = target.range
                view.scrollRangeToVisible(NSRange(location: target.start, length: 1))
                position = target.start
                selection = target
            }
        } else if selection == nil {
            context.coordinator.mark(nil, in: view)
            if view.selectedRange.length > 0 {
                view.selectedRange = NSRange(location: view.selectedRange.location, length: 0)
            }
        }
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: ReadingText
        private var marked: Passage?
        init(_ parent: ReadingText) { self.parent = parent }

        // Search and citation jumps can occur while another control has focus.
        func mark(_ target: Passage?, in view: UITextView) {
            guard marked != target else { return }
            let old = marked
            marked = target
            if let old { view.textStorage.removeAttribute(.backgroundColor, range: old.range) }
            if let target {
                view.textStorage.addAttribute(.backgroundColor, value: UIColor.systemYellow.withAlphaComponent(0.28),
                                              range: target.range)
            }
        }

        func textView(_ textView: UITextView, editMenuForTextIn range: NSRange,
                      suggestedActions: [UIMenuElement]) -> UIMenu? {
            let span = Passage(range)
            guard let quote = span.text(in: parent.text), !quote.trimmed.isEmpty else { return nil }
            let ask = UIAction(title: "问研pi", image: UIImage(systemName: "text.bubble")) { [weak self] _ in
                self?.parent.show(Destination(passage: span))
            }
            let card = UIAction(title: "制卡", image: UIImage(systemName: "rectangle.stack.badge.plus")) { [weak self] _ in
                self?.parent.show(Destination(passage: span, makingCard: true))
            }
            return UIMenu(children: [ask, card] + suggestedActions)
        }

        func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { remember(scrollView) }
        func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
            if !decelerate { remember(scrollView) }
        }
        func scrollViewDidScrollToTop(_ scrollView: UIScrollView) { parent.position = 0 }

        private func remember(_ scrollView: UIScrollView) {
            guard let view = scrollView as? UITextView else { return }
            let point = CGPoint(x: view.textContainerInset.left, y: view.contentOffset.y + view.textContainerInset.top)
            if let index = view.closestPosition(to: point) {
                parent.position = view.offset(from: view.beginningOfDocument, to: index)
            }
        }

        func textViewDidChangeSelection(_ textView: UITextView) {
            let range = textView.selectedRange
            let picked = range.length > 0 ? Passage(range) : nil
            if marked != picked { mark(nil, in: textView) }
            if parent.selection != picked { parent.selection = picked }
        }
    }
}

private struct CardSource: Identifiable {
    let id = UUID()
    let passage: Passage
    let question: String
}

struct StudyChat: View {
    @EnvironmentObject var shelf: Shelf
    @Environment(\.dismiss) private var dismiss
    let articleID: UUID
    let scope: Passage?
    let locate: (Passage) -> Void
    @State private var draft = ""
    @State private var problem: String?
    @State private var settings = false
    @State private var sending: Task<Void, Never>?
    @State private var pending = ""
    @State private var cardSource: CardSource?
    @State private var loadedDraft = false
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            if let item = shelf.find(articleID) {
                VStack(spacing: 0) {
                    if let scope, let quote = scope.text(in: item.body) {
                        Button { reveal(scope) } label: {
                            HStack {
                                Text(quote).lineLimit(2).multilineTextAlignment(.leading)
                                Spacer()
                                Image(systemName: "arrow.up.right")
                            }.padding(14).font(.subheadline)
                        }.background(Color.pine.opacity(0.08))
                    }
                    conversation(item)
                    if let problem {
                        Text(problem).font(.footnote).foregroundStyle(.red).padding(.horizontal)
                    }
                    composer(item)
                }
                .navigationTitle(scope == nil ? "研pi · 仅依据本文" : "研pi · 仅依据选段")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("返回") { dismiss() } }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("模型设置", systemImage: "gearshape") { settings = true }.disabled(sending != nil)
                    }
                }
                .sheet(isPresented: $settings) { SettingsView() }
                .sheet(item: $cardSource) { source in
                    MakeCard(item: item, span: source.passage, question: source.question)
                }
                .onAppear {
                    guard !loadedDraft else { return }
                    loadedDraft = true
                    draft = item.draft(for: scope)
                }
                .onChange(of: scenePhase) { _, phase in if phase != .active { keepDraft() } }
                .onDisappear { keepDraft(); sending?.cancel() }
            }
        }
    }

    private func conversation(_ item: Article) -> some View {
        let turns = item.turns.filter { $0.selection == scope }
        return ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if turns.isEmpty && sending == nil {
                        Text("想从哪里开始？").font(.title2.bold()).padding(.top, 32)
                        ForEach(["用一个简短的例子讲清楚", "找出最容易混淆的条件", "考我一道题，等我回答"], id: \.self) { prompt in
                            Button { draft = prompt } label: {
                                HStack { Text(prompt); Spacer(); Image(systemName: "arrow.down.left") }
                            }
                            Divider()
                        }
                    }
                    ForEach(turns) { turn in
                        Text(turn.question).padding(12).background(Color.pine.opacity(0.11), in: RoundedRectangle(cornerRadius: 15))
                            .frame(maxWidth: .infinity, alignment: .trailing)
                        Text(turn.reply).lineSpacing(5).textSelection(.enabled)
                        if !turn.citations.isEmpty {
                            ForEach(turn.citations, id: \.self) { i in
                                sourceRow(turn, index: i, item: item)
                            }
                        }
                    }
                    if sending != nil {
                        Text(pending).padding(12).background(Color.pine.opacity(0.11), in: RoundedRectangle(cornerRadius: 15))
                            .frame(maxWidth: .infinity, alignment: .trailing)
                        ProgressView("正在研读…")
                    }
                    Color.clear.frame(height: 1).id("end")
                }.padding(20)
            }
            .scrollDismissesKeyboard(.interactively)
            .onAppear { proxy.scrollTo("end", anchor: .bottom) }
            .onChange(of: sending != nil) { _, started in if started { proxy.scrollTo("end", anchor: .bottom) } }
            .onChange(of: turns.count) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
        }
    }

    private func sourceRow(_ turn: Exchange, index: Int, item: Article) -> some View {
        let span = turn.evidence[index]
        let label = item.pages(for: span) ?? "看原文"
        return HStack(spacing: 10) {
            Button { reveal(span) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text("[\(index + 1)] \(label) ↗").font(.caption.bold())
                    Text(span.text(in: item.body) ?? "").lineLimit(2).font(.footnote)
                        .foregroundStyle(.secondary).multilineTextAlignment(.leading)
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
            Button("制卡") { cardSource = CardSource(passage: span, question: turn.question) }
                .buttonStyle(.bordered)
        }
        .padding(12).background(Color.pine.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
    }

    private func keepDraft() {
        guard loadedDraft, let current = shelf.find(articleID) else { return }
        let text = sending == nil ? draft : pending
        guard current.draft(for: scope) != text else { return }
        do { try shelf.update(articleID) { $0.rememberDraft(text, for: scope) } }
        catch { problem = error.localizedDescription }
    }

    private func composer(_ item: Article) -> some View {
        HStack(alignment: .bottom) {
            TextField("提问或回答研pi", text: $draft, axis: .vertical)
                .lineLimit(1...5).padding(12).disabled(sending != nil)
                .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
            if let sending {
                Button("停止") { sending.cancel() }.frame(minHeight: 44)
            } else {
                Button { send(item) } label: {
                    Image(systemName: "arrow.up.circle.fill").font(.largeTitle).frame(width: 44, height: 44)
                }.accessibilityLabel("发送").disabled(draft.trimmed.isEmpty)
            }
        }.padding(14)
    }

    private func reveal(_ passage: Passage) {
        dismiss()
        locate(passage)
    }

    private func send(_ item: Article) {
        guard sending == nil else { return }
        problem = nil
        do {
            guard let provider = try KeyStore.read() else { settings = true; return }
            let question = draft
            pending = question
            draft = ""
            sending = Task { @MainActor in
                defer { pending = ""; sending = nil }
                do {
                    let answer = try await provider.answer(article: item, selection: scope, question: question)
                    try Task.checkCancellation()
                    try shelf.update(articleID) {
                        $0.turns.append(answer)
                        $0.rememberDraft("", for: scope)
                        $0.bookmark = scope ?? answer.citations.first.map { answer.evidence[$0] }
                    }
                } catch {
                    draft = question
                    if !Task.isCancelled { problem = error.localizedDescription }
                }
            }
        } catch { problem = error.localizedDescription }
    }
}
