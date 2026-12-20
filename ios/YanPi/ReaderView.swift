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
    @State private var readingOffset: Int?
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        if let item = shelf.find(id) {
            ReadingText(text: item.body, selection: $selection, jump: $jump,
                        initialOffset: item.readingOffset, position: $readingOffset,
                        show: { destination = $0 })
                .background(Color.paper)
                .navigationTitle(item.title).navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Menu {
                            Button("导出拾页正文", systemImage: "square.and.arrow.up") { exporting = true }
                            if let bookmark = item.bookmark {
                                Button("回到上次摘录", systemImage: "bookmark") { jump = bookmark }
                            }
                            if let last = item.turns.last {
                                Button("接着上次提问", systemImage: "bubble.left.and.bubble.right") {
                                    destination = Destination(passage: last.selection)
                                }
                            }
                        } label: { Image(systemName: "ellipsis.circle").accessibilityLabel("更多") }
                    }
                }
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    VStack(spacing: 10) {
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
                    if jump == nil && item.readingOffset == nil { jump = item.bookmark }
                    if shelf.items.first?.id != id {
                        do { try shelf.update(id) { _ in } } catch { shelf.warning = error.localizedDescription }
                    }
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

    private func savePosition() {
        guard let readingOffset, let current = shelf.find(id), current.readingOffset != readingOffset else { return }
        do { try shelf.update(id) { $0.readingOffset = readingOffset } }
        catch { shelf.warning = error.localizedDescription }
    }
}

private struct ReadingText: UIViewRepresentable {
    let text: String
    @Binding var selection: Passage?
    @Binding var jump: Passage?
    let initialOffset: Int?
    @Binding var position: Int?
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
        if let target = jump, target.text(in: text) != nil {
            DispatchQueue.main.async {
                guard jump == target else { return }
                jump = nil
                view.selectedRange = target.range
                view.scrollRangeToVisible(NSRange(location: target.start, length: 1))
                position = target.start
                selection = target
            }
        } else if selection == nil && view.selectedRange.length > 0 {
            view.selectedRange = NSRange(location: view.selectedRange.location, length: 0)
        }
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: ReadingText
        init(_ parent: ReadingText) { self.parent = parent }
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
            if parent.selection != picked { parent.selection = picked }
        }
    }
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
                .onDisappear { sending?.cancel() }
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
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack {
                                    ForEach(turn.citations, id: \.self) { i in
                                        let label = item.pages(for: turn.evidence[i]) ?? "看原文"
                                        Button("[\(i + 1)] \(label)") { reveal(turn.evidence[i]) }
                                            .buttonStyle(.bordered)
                                    }
                                }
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

    private func composer(_ item: Article) -> some View {
        HStack(alignment: .bottom) {
            TextField("提问或回答研pi", text: $draft, axis: .vertical)
                .lineLimit(1...5).padding(12)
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
                        $0.bookmark = scope ?? answer.citations.first.map { answer.evidence[$0] }
                    }
                } catch {
                    if draft.isEmpty { draft = question } else { draft = question + "\n" + draft }
                    if !Task.isCancelled { problem = error.localizedDescription }
                }
            }
        } catch { problem = error.localizedDescription }
    }
}
