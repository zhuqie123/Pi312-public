import SwiftUI

struct MakeCard: View {
    @EnvironmentObject var shelf: Shelf
    @Environment(\.dismiss) private var dismiss
    let item: Article
    let span: Passage
    @State private var prompt = ""
    @State private var error: String?

    init(item: Article, span: Passage, question: String = "") {
        self.item = item
        self.span = span
        _prompt = State(initialValue: question)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("正面") {
                    TextField("看到这段，你想考自己什么？", text: $prompt, axis: .vertical)
                        .lineLimit(2...5)
                }
                Section("翻面后显示原文") { Text(span.text(in: item.body) ?? "").lineSpacing(4) }
                if let error { Text(error).foregroundStyle(.red) }
            }
            .studyForm().navigationTitle("新建复习卡").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        do {
                            try shelf.update(item.id) {
                                $0.cards.append(ReviewCard(prompt: prompt.trimmed, passage: span))
                                $0.bookmark = span
                            }
                            dismiss()
                        } catch { self.error = error.localizedDescription }
                    }.disabled(prompt.trimmed.isEmpty)
                }
            }
        }
    }
}

struct ReviewView: View {
    @EnvironmentObject var shelf: Shelf
    @Environment(\.scenePhase) private var scenePhase
    @State private var revealed: UUID?

    var body: some View {
        NavigationStack {
            ScrollView {
                if let current = shelf.due.first {
                    VStack(alignment: .leading, spacing: 22) {
                        Label("今天还剩 \(shelf.due.count) 张", systemImage: "rectangle.stack")
                            .font(.subheadline).foregroundStyle(Color.studyLink)
                        VStack(alignment: .leading, spacing: 24) {
                            Text(current.card.prompt).font(.title2.bold())
                                .frame(maxWidth: .infinity, alignment: .leading)
                            if revealed == current.id {
                                Divider()
                                Text(current.card.passage.text(in: current.article.body) ?? "").lineSpacing(6)
                                Label(current.article.title, systemImage: "book.closed")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                        .padding(24).foregroundStyle(Color.studyInk).studyPanel(radius: 20)
                        if revealed == current.id {
                            HStack {
                                Button("还不熟") { review(current, recalled: false) }.buttonStyle(.bordered).buttonBorderShape(.capsule)
                                Spacer()
                                Button("想起来了") { review(current, recalled: true) }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                            }
                        } else {
                            Button("查看原文") { revealed = current.id }
                                .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).frame(maxWidth: .infinity)
                        }
                    }.padding(20)
                } else {
                    let next = shelf.items.flatMap(\.cards).map(\.due).min()
                    ContentUnavailableView(next == nil ? "还没有复习卡" : "今天复习完了",
                        systemImage: next == nil ? "rectangle.stack" : "checkmark.seal",
                        description: Text(next.map { "下次复习 · " + $0.formatted(date: .abbreviated, time: .omitted) } ?? "在拾页划选一段正文，点「制卡」。"))
                        .padding(.top, 60)
                }
            }
            .background(StudyBackground())
            .studyNavigation("复习")
            .onAppear { shelf.today = Date() }
            .onChange(of: scenePhase) { _, phase in if phase == .active { shelf.today = Date() } }
        }
    }

    private func review(_ current: DueCard, recalled: Bool) {
        do {
            try shelf.update(current.article.id) { article in
                if let i = article.cards.firstIndex(where: { $0.id == current.id }) {
                    article.cards[i].review(recalled: recalled)
                }
            }
            revealed = nil
        } catch { shelf.warning = error.localizedDescription }
    }
}
