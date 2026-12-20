import SwiftUI
import AVFoundation

@MainActor
private final class InterviewModel: ObservableObject {
    @Published var book = InterviewBook()
    @Published var problem: String?
    @Published var unavailable = false
    private let store = InterviewStore(url: URL.applicationSupportDirectory.appending(path: "Interview/practice.json"))

    init() { load() }

    func load() {
        do { book = try store.load(); unavailable = false }
        catch { unavailable = true; problem = "暂时读不到复试记录。原文件已保留，请解锁后重试。" }
    }

    func save() {
        guard !unavailable else { return }
        do { try store.save(book) }
        catch { problem = "复试记录未能保存，请检查本机存储。" }
    }

    func restart(_ session: InterviewSession) {
        book.active = InterviewSession(title: "重练", focus: session.focus, questions: session.retryQuestions())
        save()
    }
}

struct InterviewView: View {
    @StateObject private var model = InterviewModel()
    @State private var practicing = false
    @State private var custom = ""
    @State private var customSheet = false
    @State private var settings = false
    @State private var removing: InterviewSession?
    @State private var discard = false
    @Environment(\.scenePhase) private var phase

    private let icons = ["person.text.rectangle", "books.vertical", "waveform", "magnifyingglass", "person.2"]

    var body: some View {
        NavigationStack {
            List {
                if model.unavailable {
                    Button("重新读取本机记录") { model.load() }
                } else {
                    Section {
                        Button {
                            if model.book.active != nil { practicing = true } else { start("模拟面试") }
                        } label: { hero }.buttonStyle(.plain)
                            .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                    }
                    if model.book.active != nil {
                        Button("放弃本场", role: .destructive) { discard = true }
                    } else {
                        Section {
                            TextField("报考专业或研究方向（选填）", text: Binding(
                                get: { model.book.focus }, set: { if $0.utf16.count <= 80 { model.book.focus = $0 } }
                            )).submitLabel(.done)
                        }
                        Section("专项练习") {
                            ForEach(InterviewQuestion.groups.indices, id: \.self) { i in
                                Button { start(InterviewQuestion.groups[i]) } label: {
                                    HStack {
                                        Label(InterviewQuestion.groups[i], systemImage: icons[i])
                                        Spacer()
                                        Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                                    }
                                }
                            }
                            Button("自拟题", systemImage: "square.and.pencil") { customSheet = true }
                        }
                    }
                    if !model.book.history.isEmpty {
                        Section("最近复盘") {
                            ForEach(model.book.history) { record in
                                NavigationLink {
                                    InterviewReport(session: record, canRetry: false, restart: {})
                                } label: {
                                    VStack(alignment: .leading, spacing: 6) {
                                        Text(record.title + (record.focus.isEmpty ? "" : " · " + record.focus)).lineLimit(1)
                                        Text("\(record.date.formatted(date: .abbreviated, time: .shortened)) · \(record.completed.count) 题 · \(record.completed.filter(\.retry).count) 题待重练")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                }
                                .swipeActions(allowsFullSwipe: false) {
                                    Button("删除", role: .destructive) { removing = record }
                                    if model.book.active == nil {
                                        Button("重练") { model.restart(record); practicing = true }.tint(.pine)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("复试")
            .scrollContentBackground(.hidden).background(Color.paper)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("模型设置", systemImage: "gearshape") { settings = true }
                }
            }
            .navigationDestination(isPresented: $practicing) { InterviewRoom(model: model) }
            .sheet(isPresented: $settings) { SettingsView() }
            .sheet(isPresented: $customSheet) {
                NavigationStack {
                    Form {
                        TextField("输入或粘贴一道复试题", text: $custom, axis: .vertical).lineLimit(4...10)
                        Text("\(custom.utf16.count) / 500").font(.caption).foregroundStyle(.secondary)
                    }
                    .navigationTitle("自拟题").navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("取消") { customSheet = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("开始") { customSheet = false; start("自拟题") }
                                .disabled(custom.trimmed.isEmpty || custom.utf16.count > 500)
                        }
                    }
                }.presentationDetents([.medium, .large])
            }
            .alert("放弃未完成的练习？", isPresented: $discard) {
                Button("取消", role: .cancel) {}
                Button("放弃", role: .destructive) { model.book.active = nil; model.save() }
            }
            .alert("删除这场复盘？", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), presenting: removing) { session in
                Button("取消", role: .cancel) {}
                Button("删除", role: .destructive) { model.book.history.removeAll { $0.id == session.id }; model.save() }
            }
            .onChange(of: phase) { _, new in if new != .active { model.save() } }
            .onDisappear { model.save() }
        }
        .alert("复试练习", isPresented: Binding(get: { model.problem != nil }, set: { if !$0 { model.problem = nil } })) {
            Button("好") { model.problem = nil }
        } message: { Text(model.problem ?? "") }
    }

    private var hero: some View {
        let active = model.book.active
        return VStack(alignment: .leading, spacing: 19) {
            HStack {
                Label(active == nil ? "模拟面试" : "继续练习", systemImage: "person.wave.2")
                Spacer()
                Text(active.map { "第 \($0.completed.count + 1) / \($0.questions.count) 题" } ?? "3 题")
            }.font(.subheadline.weight(.medium)).foregroundStyle(Color(red: 0.96, green: 0.87, blue: 0.68))
            Text(active?.title ?? "来一场复试模拟").font(.title2.bold())
            HStack {
                Text(active?.current?.text ?? "自我介绍 · 专业问答 · 英语口语").lineLimit(2).multilineTextAlignment(.leading)
                Spacer()
                Image(systemName: "arrow.right.circle.fill").font(.title2)
            }.font(.subheadline)
        }
        .padding(22).foregroundStyle(.white)
        .background(LinearGradient(colors: [Color(red: 0.04, green: 0.21, blue: 0.22), Color(red: 0.09, green: 0.39, blue: 0.34)], startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 20))
    }

    private func start(_ group: String) {
        do {
            try model.book.start(group, custom: custom)
            custom = ""
            model.save()
            practicing = true
        } catch { model.problem = error.localizedDescription }
    }
}

private struct InterviewRoom: View {
    @ObservedObject var model: InterviewModel
    @State private var report: InterviewSession?
    @State private var started: Date?
    @State private var settings = false
    @State private var problem: String?
    @State private var scoring: Task<Void, Never>?
    @State private var voice = AVSpeechSynthesizer()
    @Environment(\.scenePhase) private var phase

    var body: some View {
        Group {
            if let report {
                InterviewReport(session: report, canRetry: true) {
                    model.restart(report)
                    self.report = nil
                    started = Date()
                }
            } else if let session = model.book.active, let question = session.current {
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        HStack {
                            Text(question.followUp.isEmpty ? question.group : "追问 · " + question.group)
                            Spacer()
                            Text("第 \(session.completed.count + 1) / \(session.questions.count) 题")
                        }.font(.subheadline).foregroundStyle(Color.pine)
                        ProgressView(value: Double(session.completed.count + 1), total: Double(session.questions.count))
                        Text(question.text).font(.title3.bold()).lineSpacing(5).textSelection(.enabled)
                        if let turn = session.review {
                            review(turn, session: session)
                        } else {
                            response(question, session: session)
                        }
                    }.padding(20)
                }
                .id("\(session.id)-\(session.completed.count)-\(session.review != nil)")
                .scrollDismissesKeyboard(.interactively)
                .background(Color.paper).navigationTitle(session.title)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .sheet(isPresented: $settings) { SettingsView() }
        .onAppear { resume() }
        .onDisappear { pause() }
        .onChange(of: phase) { _, next in if next == .active { resume() } else { pause() } }
        .task(id: model.book.active?.draft) {
            try? await Task.sleep(for: .milliseconds(500))
            if !Task.isCancelled { model.save() }
        }
    }

    private func response(_ question: InterviewQuestion, session: InterviewSession) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                TimelineView(.periodic(from: .now, by: 1)) { clock in
                    let seconds = session.elapsed + max(0, Int(clock.date.timeIntervalSince(started ?? clock.date)))
                    Text("\(seconds) 秒 · 建议 \(question.seconds) 秒").monospacedDigit()
                        .foregroundStyle(seconds > question.seconds ? Color.orange : Color.secondary)
                }
                Spacer()
                Button("读题", systemImage: "speaker.wave.2") {
                    if voice.isSpeaking { voice.stopSpeaking(at: .immediate); return }
                    let utterance = AVSpeechUtterance(string: question.text)
                    utterance.voice = AVSpeechSynthesisVoice(language: question.group == "英语口语" ? "en-US" : "zh-CN")
                    voice.speak(utterance)
                }
            }.font(.subheadline)
            TextField("写下回答，或用键盘听写", text: Binding(
                get: { model.book.active?.draft ?? "" }, set: { model.book.active?.draft = $0 }
            ), axis: .vertical)
            .lineLimit(6...14).padding(14)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16))
            Text("\(session.draft.utf16.count) / 2000").font(.caption).foregroundStyle(.secondary)
            Button {
                pause()
                do { try model.book.active?.submit(); model.save() }
                catch { model.problem = error.localizedDescription; resume() }
            } label: { Text("完成作答").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).controlSize(.large)
                .disabled(session.draft.trimmed.isEmpty || session.draft.utf16.count > 2000)
        }
    }

    private func review(_ turn: InterviewResult, session: InterviewSession) -> some View {
        VStack(alignment: .leading, spacing: 15) {
            InterviewAnswer(turn: turn)
            if turn.feedback == nil {
                if let scoring {
                    HStack { ProgressView("正在点评…"); Spacer(); Button("停止") { scoring.cancel() } }
                } else {
                    Button(turn.question.followUp.isEmpty ? "AI 点评" : "AI 点评并定制追问", systemImage: "sparkles") { critique(turn, focus: session.focus) }
                    Text("仅向所选模型发送方向、题型、本题与作答，可能产生费用。")
                        .font(.caption).foregroundStyle(.secondary)
                }
                if let problem { Text(problem).font(.footnote).foregroundStyle(.red) }
            }
            Toggle("加入重练", isOn: Binding(
                get: { model.book.active?.review?.retry ?? false },
                set: { model.book.active?.review?.retry = $0; model.save() }
            ))
            HStack {
                if !turn.question.followUp.isEmpty {
                    Button("追问一题") { advance(true) }.buttonStyle(.bordered)
                }
                Spacer()
                Button(session.completed.count + 1 == session.questions.count ? "完成复盘" : "下一题") { advance(false) }
                    .buttonStyle(.borderedProminent)
            }.disabled(scoring != nil)
        }
    }

    private func resume() {
        if started == nil && model.book.active?.review == nil && model.book.active != nil { started = Date() }
    }

    private func pause() {
        voice.stopSpeaking(at: .immediate)
        scoring?.cancel()
        if let started {
            model.book.active?.elapsed += max(0, Int(Date().timeIntervalSince(started)))
            self.started = nil
        }
        model.save()
    }

    private func advance(_ follow: Bool) {
        do {
            let retry = model.book.active?.review?.retry ?? false
            report = try model.book.finishQuestion(retry: retry, follow: follow)
            problem = nil
            model.save()
            resume()
        } catch { model.problem = error.localizedDescription }
    }

    private func critique(_ turn: InterviewResult, focus: String) {
        problem = nil
        do {
            guard let provider = try KeyStore.read() else { settings = true; return }
            scoring = Task { @MainActor in
                defer { scoring = nil }
                do {
                    let result = try await provider.critique(turn, focus: focus)
                    guard !Task.isCancelled, model.book.active?.review?.id == turn.id else { return }
                    model.book.active?.review?.feedback = result
                    model.save()
                } catch { if !Task.isCancelled { problem = error.localizedDescription } }
            }
        } catch { problem = error.localizedDescription }
    }
}

private struct InterviewAnswer: View {
    let turn: InterviewResult
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("我的作答 · \(turn.elapsed) 秒").font(.caption).foregroundStyle(.secondary)
            Text(turn.answer).lineSpacing(4).textSelection(.enabled)
            Divider()
            Text("对照要点").font(.headline)
            ForEach(turn.question.points, id: \.self) { point in
                Label(point, systemImage: "circle.dotted").font(.subheadline)
            }
            if let feedback = turn.feedback {
                Divider()
                Text("AI 点评").font(.headline).foregroundStyle(Color.pine)
                Text(feedback.keep)
                Text(feedback.improve)
            }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(16)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16))
    }
}

private struct InterviewReport: View {
    let session: InterviewSession
    let canRetry: Bool
    let restart: () -> Void
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                let count = session.completed.filter(\.retry).count
                Text("\(session.completed.count) 题 · 共 \(session.completed.reduce(0) { $0 + $1.elapsed }) 秒 · \(count) 题待重练")
                    .font(.headline).foregroundStyle(Color.pine)
                if canRetry {
                    Button(count == 0 ? "再练一遍" : "只练标记题", action: restart).buttonStyle(.borderedProminent)
                }
                ForEach(session.completed) { turn in
                    Text((turn.retry ? "★ " : "") + turn.question.text).font(.headline)
                    InterviewAnswer(turn: turn)
                }
            }.padding(20)
        }.background(Color.paper).navigationTitle("复试复盘").navigationBarTitleDisplayMode(.inline)
    }
}
