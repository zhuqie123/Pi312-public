"""Installable bundle test in WebKit and Chromium. Run after node mobile/build.mjs."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from pathlib import Path
from threading import Thread
import json
import os

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent
class NoStoreHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        super().end_headers()

handler = partial(NoStoreHandler, directory=str(root / "dist"))

output = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "yanpi-tests"
output.mkdir(exist_ok=True)

def exercise(playwright, name):
    http = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    Thread(target=http.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{http.server_port}/"
    browser = getattr(playwright,name).launch(executable_path=os.environ.get("CHROMIUM_PATH") if name == "chromium" else None)
    context = browser.new_context(viewport={"width":375,"height":812},is_mobile=True,has_touch=True,
                                  locale="zh-CN",device_scale_factor=2)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(12000)
    page.goto(url)
    def click(go):
        page.locator(f'button[data-go="{go}"]:visible').first.click()
    def screenshot(tab):
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=output / f"{name}-{tab}.png")
    try:
        expect(page.locator("h1")).to_contain_text("负强化")
        page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
        screenshot("shelf")
        page.set_viewport_size({"width":320,"height":640})
        page.emulate_media(color_scheme="dark")
        expect(page.locator(".hero .primary")).to_be_visible()
        expect(page.locator("nav [aria-current=page]")).to_have_text("拾页")
        screenshot("narrow-dark")
        page.emulate_media(color_scheme="light")
        page.set_viewport_size({"width":375,"height":812})
        # A private, deterministic gateway stub. No student credential or paid API is used.
        fake_key = "yp_" + "A"*43
        # Exercise the UI independent of WebKit's preflight interception.
        # Real Origin/preflight/authorization checks run in gateway.test.mjs.
        page.evaluate("""key=>{
          const normal=window.fetch.bind(window)
          window.fetch=async (path,opts)=>{
            if(String(path)!=="https://study.example.org/v1/usage")return normal(path,opts)
            if(opts.headers.Authorization!=="Bearer "+key||opts.redirect!=="error")throw Error("bad access code")
            return new Response(JSON.stringify({remaining:32100}),{status:200})
          }
        }""",fake_key)
        page.on("dialog", lambda d: d.accept())
        click("prefs")
        expect(page.locator("button[data-go=version]")).to_be_visible()
        page.get_by_text("使用研pi接入码",exact=True).click()
        page.fill("#invite","YP1 https://study.example.org "+fake_key)
        click("activate")
        expect(page.locator("aside")).to_contain_text("32100")
        click("prefs")
        expect(page.locator("#allowance")).to_contain_text("32100")
        click("close")
        with page.expect_download() as export:
            click("prefs")
            click("export")
        assert fake_key not in export.value.path().read_text()
        click("close")
        click("add")
        page.locator("#file").set_input_files({"name":"笔记.md","mimeType":"text/markdown",
          "buffer":'---\ntitle: "学习资料"\ntype: shiye\n---\n难点 <img src=x> \n<!-- shiye:annotations -->\n隐私'.encode()})
        expect(page.locator("article")).to_have_text("难点 <img src=x>")
        assert not page.locator("article img").count()
        click("card")
        page.fill("#front","难点是什么？")
        page.fill("#back","回忆和再认")
        click("saveCard")
        click("library")
        click("cards")
        click("flip")
        expect(page.locator("#answer")).to_contain_text("回忆和再认")
        expect(page.locator("[data-go=known]")).to_contain_text("明天")
        click("known")
        click("interview")
        page.fill("#major","心理学")
        click("mock")
        click("time")
        page.fill("#draft","我对学习与记忆感兴趣")
        click("library")
        expect(page.locator("main")).to_contain_text("继续上次")
        page.wait_for_function("!!navigator.serviceWorker.controller")
        # Stop the real origin. WebKit's synthetic offline flag can abort even a cached navigation.
        http.shutdown()
        http.server_close()
        page.goto(url+"index.html")
        page.goto(url)
        expect(page.locator("h1")).to_have_text("学习资料")
        for asset in ("theme.css", "hills.svg"):
            assert page.evaluate("path => fetch(path).then(r => r.ok)", asset), asset
        assert "hills.svg" in page.locator(".hero").evaluate("e => getComputedStyle(e).backgroundImage")
        click("interview")
        expect(page.locator("#draft")).to_have_value("我对学习与记忆感兴趣")
        screenshot("interview")
        click("finish")
        click("follow")
        expect(page.locator("h2")).to_contain_text("自由练习")
        for label in ["专业问答","英语口语"]:
            click("finish")
            click("next")
            expect(page.locator("h2")).to_contain_text(label)
        click("finish")
        click("next")
        expect(page.locator("details")).to_have_count(4)
        click("prefs")
        with page.expect_download() as event:
            click("export")
        saved = json.loads(event.value.path().read_text())
        assert len(saved["data"]["history"]) == 4
        assert saved["data"]["cards"][0]["level"] == 1
        assert "隐私" not in json.dumps(saved, ensure_ascii=False)
        page.locator("#file").set_input_files({"name":"study.json","mimeType":"application/json",
            "buffer":json.dumps(saved).encode()})
        expect(page.locator("h1")).to_have_text("学习资料")
        # Run the review clock in a fresh, offline page. No wall-clock sleeps.
        page.close()
        page = context.new_page()
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.clock.install()
        page.goto(url)
        click("cards")
        expect(page.locator("main")).to_contain_text("这一轮复习完成了")
        page.clock.fast_forward(24 * 60 * 60 * 1000 + 1000)
        expect(page.locator("#dueCount")).to_have_text("还有 1 张待复习")
        click("flip")
        expect(page.locator("[data-go=known]")).to_contain_text("3 天后")
        click("again")
        page.clock.fast_forward(9 * 60 * 1000)
        expect(page.locator("main")).to_contain_text("这一轮复习完成了")
        page.clock.fast_forward(61 * 1000)
        expect(page.locator("[data-go=flip]")).to_be_visible()
        expect(page.locator("#answer")).to_be_hidden()
        page.fill("#recallDraft","先说判断依据")
        click("flip")
        expect(page.locator("#ownRecall")).to_have_text("先说判断依据")
        expect(page.locator("[data-go=again]")).to_contain_text("明天")
        click("again")
        page.clock.fast_forward(11 * 60 * 1000)
        expect(page.locator("[data-go=flip]")).to_have_count(0)
        page.clock.fast_forward(24 * 60 * 60 * 1000)
        expect(page.locator("#recallDraft")).to_have_value("")
        click("flip")
        expect(page.locator("[data-go=known]")).to_contain_text("明天")
        click("partial")
        expect(page.locator("[data-go=flip]")).to_have_count(0)
        assert not errors, errors
        print(name,"offline startup, Shiye, spaced review, timed mock, drafts and backup OK")
    finally:
        if errors:
            print("JS errors", errors)
        browser.close()

with sync_playwright() as playwright:
    for engine in os.environ.get("ENGINES", "webkit chromium").split():
        exercise(playwright,engine)
