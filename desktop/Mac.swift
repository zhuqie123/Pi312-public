import AppKit
import WebKit
final class StudyApp: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    let child = Process()
    let window = NSWindow(contentRect:NSRect(x:0,y:0,width:1260,height:820),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
    let web = WKWebView()
    var base:URL?
    func applicationDidFinishLaunching(_ notification:Notification) {
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle:"退出研pi",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        menu.addItem(withTitle:"研pi",action:nil,keyEquivalent:"").submenu = appMenu
        let edit = NSMenu()
        for (name,sel,key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:name,action:NSSelectorFromString(sel),keyEquivalent:key)
        }
        menu.addItem(withTitle:"编辑",action:nil,keyEquivalent:"").submenu = edit
        NSApp.mainMenu = menu
        window.title = "研pi · 考研通用 Agent"
        window.minSize = NSSize(width:840,height:560)
        window.isReleasedWhenClosed = false
        window.contentView = web
        web.uiDelegate = self
        web.navigationDelegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        let root = Bundle.main.resourceURL!.appendingPathComponent("core")
        child.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/node")
        child.currentDirectoryURL = root
        child.arguments = ["server.mjs"]
        var env = ProcessInfo.processInfo.environment
        let data = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Pi312")
        env["PI312_HOME"] = data.path
        env["NO_OPEN"] = "1"
        env["PORT"] = "0"
        child.environment = env
        let pipe = Pipe()
        child.standardOutput = pipe
        pipe.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            let line = String(decoding:data,as:UTF8.self).components(separatedBy:"\n")[0]
            if data.isEmpty {handle.readabilityHandler = nil}
            DispatchQueue.main.async {
                if self.base == nil,let url = URL(string:line),url.host == "127.0.0.1" {
                    self.base = url
                    self.web.load(URLRequest(url:url))
                }
            }
        }
        do {try child.run()} catch {fail()}
        DispatchQueue.main.asyncAfter(deadline:.now()+15) { if self.base == nil {self.fail()} }
    }
    func fail(){let a = NSAlert();a.messageText = "本机服务启动失败，请检查解压是否完整。";a.runModal();NSApp.terminate(nil)}
    func applicationShouldTerminateAfterLastWindowClosed(_ app:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){if child.isRunning {child.terminate()}}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        let url = action.request.url
        if action.navigationType == .linkActivated, let link = url, ["https","http"].contains(link.scheme ?? ""), link.host != "127.0.0.1" {
            NSWorkspace.shared.open(link)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(url?.host == "127.0.0.1" && url?.port == base?.port ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?)->Void){
        let p = NSOpenPanel();p.allowsMultipleSelection = parameters.allowsMultipleSelection
        completionHandler(p.runModal() == .OK ? p.urls : nil)
    }
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){
        let a = NSAlert();a.messageText = message;a.addButton(withTitle:"确认");a.addButton(withTitle:"取消")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void){
        let a = NSAlert();a.messageText = message;a.runModal();completionHandler()
    }
}
let app = NSApplication.shared
let delegate = StudyApp()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
