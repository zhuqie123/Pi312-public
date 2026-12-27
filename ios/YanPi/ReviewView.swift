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
    @State private var revealed: UUID?
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                if let current = shelf.due.first {
                    VStack(alignment: .leading, spacing: 22) {
                        Label("待抽背 \(shelf.due.count) 张", systemImage: "rectangle.stack")
                            .font(.subheadline).foregroundStyle(Color.studyLink)
                        VStack(alignment: .leading, spacing: 24) {
                            Text(current.card.prompt).font(.title2.bold())
                                .frame(maxWidth: .infinity, alignment: .leading)
                            if revealed == current.id {
                                if !draft.trimmed.isEmpty { Text(draft).foregroundStyle(.secondary) }
                                Divider()
                                Text(current.card.passage.text(in: current.article.body) ?? "").lineSpacing(6)
                                Label(current.article.title, systemImage: "book.closed")
                                    .font(.footnote).foregroundStyle(.secondary)
                            } else {
                                TextField("先说一遍，或写下关键词", text: $draft, axis: .vertical)
                                    .lineLimit(2...5).textFieldStyle(.roundedBorder)
                            }
                        }
                        .padding(24).foregroundStyle(Color.studyInk).studyPanel(radius: 20)
                        if revealed == current.id {
                            ViewThatFits(in: .horizontal) {
                                HStack(spacing: 12) { ratings(current) }
                                VStack(spacing: 12) { ratings(current) }
                            }
                        } else {
                            Button("核对原文") { revealed = current.id }
                                .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).frame(maxWidth: .infinity)
                        }
                    }.padding(20)
                } else {
                    let next = shelf.items.flatMap(\.cards).map(\.due).min()
                    ContentUnavailableView(next == nil ? "还没有复习卡" : "这一轮抽背完成了",
                        systemImage: next == nil ? "rectangle.stack" : "checkmark.seal",
                        description: Text(next.map { "下次抽背 · " + $0.formatted(date: .abbreviated, time: .shortened) } ?? "在拾页划选一段正文，点「制卡」。"))
                        .padding(.top, 60)
                }
            }
            .background(StudyBackground())
            .studyNavigation("闭卷抽背")
            .onChange(of: shelf.due.first?.id) { _, _ in draft = ""; revealed = nil }
            .onAppear { shelf.today = Date() }
        }
    }

    @ViewBuilder private func ratings(_ current: DueCard) -> some View {
        rating(current, .again).buttonStyle(.bordered)
        rating(current, .partial).buttonStyle(.bordered)
        rating(current, .independent).buttonStyle(.borderedProminent)
    }

    private func rating(_ current: DueCard, _ grade: RecallRating) -> some View {
        let days = current.card.nextInterval(grade)
        return Button { review(current, grade) } label: {
            VStack(spacing: 3) {
                Text(grade.rawValue).font(.subheadline.weight(.semibold))
                Text(days == 0 ? "10 分钟后" : days == 1 ? "明天" : "\(days) 天后").font(.footnote)
            }.frame(maxWidth: .infinity, minHeight: 46)
        }.buttonBorderShape(.roundedRectangle(radius: 16))
    }

    private func review(_ current: DueCard, _ grade: RecallRating) {
        do {
            try shelf.review(current, rating: grade)
            draft = ""
            revealed = nil
        } catch { shelf.warning = error.localizedDescription }
    }
}
