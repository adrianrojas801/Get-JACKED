"""Saving, syncing and offline, in a real browser over HTTP: server errors, two devices, live changes, long histories,
the service worker on a weak signal, and the security headers in vercel.json.
Supabase is tests/mock-supabase.js. Every scenario has its own browser profile, so they all run at the same time."""
import asyncio, datetime, functools, http.server, json, os, pathlib, re, sys, threading, time
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK = (ROOT / "tests" / "mock-supabase.js").read_bytes()
HEADERS = json.loads((ROOT / "vercel.json").read_text())["headers"]
TODAY = datetime.date.today()
RESULTS = []
ago = lambda n: (TODAY - datetime.timedelta(days=n)).isoformat()
D0 = f"days/{ago(0)}"
PROGRAM = {"days": {"a": {"t": "Back day", "ex": [{"n": "Lat pulldown", "s": 3, "r": "8-12", "rest": 90}]}}, "order": ["a"], "sched": ["a"] * 7}
BASE = {"settings/main": {"cal": 2400, "pro": 150, "goal": 170, "focus": [], "welcomed": True, "program": PROGRAM},
        f"days/{ago(1)}": {"date": ago(1), "food": [{"n": "Burrito", "c": 700, "p": 40, "q": 1}], "steps": 9000}}


def check(ok, name, detail=""):
    RESULTS.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name + (f"\n      {detail}" if detail and not ok else ""), flush=True)


class Site(http.server.ThreadingHTTPServer):
    """The repo as Vercel would serve it, vercel.json's headers included, with the fake Supabase in place of the real one.
    One per scenario: `down` drops every request, `status` answers with an error, `slow` holds back the paths it lists
    (seconds), and `version` adds a line to every script, the way a new deploy changes them."""
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
        self.down, self.status, self.slow, self.version = False, 200, {}, None
        self.url = f"http://127.0.0.1:{self.server_port}/"
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def handle_error(self, *a): pass


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

    def end_headers(self):
        for rule in HEADERS:
            if re.fullmatch(rule["source"], self.path.split("?")[0]):
                for h in rule["headers"]:
                    self.send_header(h["key"], h["value"])
        super().end_headers()

    def do_GET(self):
        site, path = self.server, self.path.split("?")[0]
        time.sleep(site.slow.get(path, 0))
        if site.down:
            self.close_connection = True; self.connection.close(); return
        if site.status != 200:
            return self.send_error(site.status)
        if not path.endswith(".js"):
            return super().do_GET()
        body = MOCK if path == "/vendor/supabase.js" else (ROOT / path[1:]).read_bytes()
        if site.version and path != "/sw.js":
            body += f"\n;(window.__v = window.__v || {{}})['{path}'] = {site.version};".encode()
        self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(body)))
        self.end_headers(); self.wfile.write(body)


async def open_app(browser, site, docs=None):
    ctx = await browser.new_context(viewport={"width": 390, "height": 844})
    rows = json.dumps(json.dumps(BASE if docs is None else docs))
    await ctx.add_init_script(f"if(!sessionStorage.getItem('mockdocs'))sessionStorage.setItem('mockdocs',{rows})")
    page = await ctx.new_page(); page.errs = []; page.set_default_timeout(10000)
    page.on("pageerror", lambda e: page.errs.append(str(e)))
    page.on("console", lambda m: "Content Security Policy" in m.text and page.errs.append(m.text))
    await page.goto(site.url)
    await page.fill("#lem", "test@example.com"); await page.fill("#lpw", "pw12345678"); await page.click("#lbtn")
    await synced(page)
    return page


async def synced(page):
    await page.wait_for_function("() => S.synced", timeout=20000)


async def until(page, js, ms=5000):
    """True once the condition holds, False if it never does."""
    try:
        await page.wait_for_function("() => " + js, timeout=ms, polling=25); return True
    except Exception:
        return False


async def weigh(page, lbs):
    await page.fill("input[data-day=weight]", lbs)
    await page.evaluate("document.activeElement.blur()")   # the page isn't redrawn while you're typing


async def server_error(browser, site):
    page = await open_app(browser, site)
    await page.evaluate("RETRY_SEC.fill(0.3); __fail = {message: 'upstream error', status: 503}")
    await weigh(page, "171.7")
    told = await until(page, "S.saveNote", 8000)
    kept = await page.evaluate(f"JSON.parse(localStorage.getItem(lsKey('out')) || '{{}}')['{D0}']")
    check(told and kept and kept["patch"]["weight"] == 171.7 and "kept on this phone" in await page.inner_text("#app"),
          "A save the server refuses stays on the phone, and the app says so", kept)
    await page.evaluate("S.db.pullAll()"); await page.wait_for_timeout(500)
    check(await page.evaluate("S.days[today()].weight") == 171.7, "A sync in the meantime doesn't undo it")
    await page.reload(); sent = await until(page, f"(__docs['{D0}'] || {{}}).weight === 171.7", 8000)
    check(sent, "Closing the app loses nothing: the change is sent the next time it opens")
    await synced(page)
    await page.evaluate("RETRY_SEC.fill(0.3); __fail = {message: 'upstream error', status: 503}")
    await weigh(page, "170.1"); await until(page, "S.saveNote", 8000)
    await page.evaluate("__fail = null")
    ok = await until(page, f"__docs['{D0}'].weight === 170.1 && !unsent()", 8000)
    check(ok and await page.evaluate("S.note") is None and "Saved" in await page.inner_text("#status"),
          "Once the server answers again, the change goes out and the message clears")
    return page


async def two_devices(browser, site):
    page = await open_app(browser, site)
    # The laptop logged today, and this phone hasn't heard about it yet.
    await page.evaluate(f"__docs['{D0}'] = {{date: today(), food: [{{n: 'Oatmeal', c: 300, p: 12, q: 1}}], steps: 4000}}")
    await weigh(page, "170.2"); await until(page, f"__docs['{D0}'].weight === 170.2")
    doc = await page.evaluate(f"__docs['{D0}']")
    check(doc["steps"] == 4000 and doc["food"][0]["n"] == "Oatmeal", "The first save on a day the phone hasn't seen keeps what's already there", doc)
    check(await until(page, "(S.days[today()].food || []).length === 1 && document.querySelector('#app').innerText.includes('Oatmeal')"),
          "Then the phone picks up the other device's food")
    await page.evaluate("__docs['settings/main'].cal = 2550; (() => {const s = clone(cfg()); s.goal = 180; putSettings(s)})()")
    await until(page, "!unsent()")
    s = await page.evaluate("__docs['settings/main']")
    check(s["cal"] == 2550 and s["goal"] == 180 and s["program"], "Two devices changing different settings both keep their change", s)
    await page.evaluate("(() => {const s = clone(cfg()); delete s.welcomed; putSettings(s)})()"); await until(page, "!unsent()")
    check(await page.evaluate("__docs['settings/main'].welcomed") is None, "A setting that's removed is removed on the server too")
    n = await page.evaluate("__calls.length"); await page.evaluate("putSettings(clone(cfg()))"); await page.wait_for_timeout(100)
    check(await page.evaluate("__calls.length") == n, "Saving settings that didn't change sends nothing")
    return page


async def live(browser, site):
    page = await open_app(browser, site)
    await page.wait_for_timeout(600)
    n = await page.evaluate("__calls.filter(c => c[0] === 'docs').length")
    await page.evaluate("__live({coll: 'days', id: today(), data: {date: today(), food: [{n: 'Pho', c: 600, p: 35, q: 1}], steps: 5100}})")
    shown = await until(page, "document.querySelector('#app').innerText.includes('Pho')", 1500)
    check(shown and await page.evaluate("__calls.filter(c => c[0] === 'docs').length") == n, "A change from another device shows up at once, with no extra download")
    await page.evaluate("__live({coll: 'settings', id: 'main', data: Object.assign({}, S.settings, {cal: 2222})})")
    check(await until(page, "T().cal === 2222 && S.settings.program"), "Live settings changes apply too")
    # Two quick saves: the notice about the first one arrives after the second one landed.
    late = """async () => {const k = today(); let d = dayDoc(k); d.weight = 171; putDay(k, d); while (unsent()) await sleep(10); const old = clone(__docs['days/' + k]);
      d = dayDoc(k); addFood(d, {n: 'Eggs', c: 200, p: 18}); putDay(k, d); while (unsent()) await sleep(10); const now = clone(__docs['days/' + k]);
      const seen = []; __live({coll: 'days', id: k, data: old}); __docs['days/' + k] = now; __stamp('days/' + k);
      for (let i = 0; i < 40; i++) {seen.push(S.days[k].food.length); await sleep(20)} return seen}"""
    seen = await page.evaluate(late)
    check(set(seen) == {2}, "A late notice about an earlier save doesn't take back a newer one", seen)
    # A pull that was already on its way when something was saved.
    race = """async () => {const k = today(), real = SB.from; SB.from = t => {const q = real(t), then = q.then; q.then = (a, b) => then.call(q, async r => {await sleep(300); return a(r)}, b); return q};
      __stamp('days/' + k); S.db.pullAll(); await sleep(320); SB.from = real; const d = dayDoc(k); addFood(d, {n: 'Toast', c: 90, p: 3}); putDay(k, d);
      const seen = []; for (let i = 0; i < 50; i++) {seen.push(S.days[k].food.length); await sleep(20)} return seen}"""
    seen = await page.evaluate(race)
    check(set(seen) == {3}, "A sync that started before a save doesn't undo it", seen)
    return page


async def long_history(browser, site):
    docs = dict(BASE)
    for i in range(1, 1301):
        docs[f"days/{ago(i)}"] = {"date": ago(i), "food": [], "weight": 170}
    page = await open_app(browser, site, docs)
    n = await page.evaluate("Object.keys(S.days).length")
    check(n == 1300, "All days load when there are more than 1,000 (the API's limit for one request)", n)
    await page.wait_for_timeout(600)
    await page.evaluate(f"__docs['days/{ago(1250)}'].weight = 155; __stamp('days/{ago(1250)}'); __lastPull = null; S.db.pullAll()")
    ok = await until(page, f"S.days['{ago(1250)}'].weight === 155")
    got = await page.evaluate("__lastPull")
    check(ok and got and got["after"] and got["n"] < 5, "Coming back to the app downloads only what changed", got)
    return page


async def full_phone(browser, site):
    page = await open_app(browser, site)
    await page.evaluate("""() => {window.__fail = {message: 'upstream error', status: 503}; writeCopy(); let s = 'x'.repeat(1 << 20);
      while (s.length > 8) {try {localStorage.setItem('fill' + Math.random(), s)} catch (e) {s = s.slice(0, s.length >> 1)}}}""")
    await page.evaluate("(() => {const d = dayDoc(today()); d.note = 'n'.repeat(100); putDay(today(), d)})()"); await page.wait_for_timeout(200)
    out = await page.evaluate("localStorage.getItem(lsKey('out'))")
    check(out and "nnnn" in out, "With the phone's storage full, an unsent change still gets kept")
    return page


async def sign_out(browser, site):
    page = await open_app(browser, site)
    await page.evaluate("RETRY_SEC.fill(60); __fail = {message: 'upstream error', status: 503}")
    await weigh(page, "169"); await page.click("#me")
    await page.click("button[data-act=signout]")
    warned = await until(page, "document.querySelector('#app').innerText.includes('haven’t been sent yet')", 8000)
    check(warned and await page.evaluate("!!localStorage.getItem('mocksess')"), "Signing out with unsent changes warns first")
    await page.click("button[data-act=signout]")
    check(await until(page, "document.body.classList.contains('signedout') && !localStorage.getItem('gj_out_u1')", 8000), "The second tap signs out and clears the phone")
    return page


async def ready(page):
    """The service worker is running this page and has the whole set of files saved."""
    await page.evaluate("navigator.serviceWorker.ready")
    ok = await until(page, "navigator.serviceWorker.controller", 8000)
    names = await page.evaluate("caches.keys().then(async k => (await (await caches.open(k[0])).keys()).map(r => new URL(r.url).pathname))")
    return ok and "/js/app.js" in names and "/" in names and "/fonts/big-shoulders-display.woff2" in names


async def no_signal(browser, site):
    page = await open_app(browser, site)
    check(await ready(page), "The app's files are saved on the phone the first time it opens")
    site.down = True; await page.evaluate("sessionStorage.setItem('mockoffline', '1'); writeCopy()")
    await page.reload(); await until(page, "S.loaded")
    check(await page.locator("#hero .ring").count() == 3, "With no signal at all, the app opens with your data")
    font = await page.evaluate('document.fonts.load("800 20px \\"Big Shoulders Display\\"").then(f => f.length)')
    check(font == 1, "The heading font works offline")
    site.down = False; site.status = 503
    await page.reload(); await until(page, "S.loaded")
    check(await page.locator("#hero .ring").count() == 3, "When the site answers with an error, the saved copy opens instead")
    return page


async def weak_signal(browser, site):
    versions = "Object.values(window.__v || {}).join()"
    page = await open_app(browser, site); await ready(page)
    site.version = 2
    await page.reload(); await synced(page)
    new = await page.evaluate(versions)
    check(set(new.split(",")) == {"2"} and len(new.split(",")) == 12, "A new version shows up the first time the app opens with a good signal", new)
    site.version = 3; site.slow = {"/js/plan.js": 6}   # everything arrives quickly except one file
    t0 = time.time(); await page.reload(); await synced(page); took = time.time() - t0
    check(took < 5.5, "On a weak signal the app opens from the phone within a few seconds", f"{took:.1f} s")
    got = await page.evaluate(versions)
    check(set(got.split(",")) == {"2"}, "It never mixes old and new files", got)
    await page.wait_for_timeout(3500); site.slow = {}; site.down = True
    await page.reload(); await synced(page); got = await page.evaluate(versions)
    check(set(got.split(",")) == {"3"}, "The slow download finishes in the background and is used next time", got)
    return page


async def headers(browser, site):
    page = await open_app(browser, site)
    for tab in ("workout", "progress", "plan", "today"):
        await page.click(f"nav button[data-tab={tab}]"); await page.wait_for_timeout(150)
    blob = """(type, src) => new Promise(r => {const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false);
      const c = document.createElement('canvas'); c.width = c.height = 2; c.toBlob(b => {i.src = URL.createObjectURL(b)})})"""
    check(await page.evaluate(blob) and not page.errs, "Every screen and photo previews work under the security headers", page.errs)
    leaks = await page.evaluate("""async () => {const out = []; for (const f of [() => fetch('https://example.com/'), () => {const s = document.createElement('script'); s.textContent = 'window.__x = 1'; document.body.append(s); return Promise.reject()}])
      try {await f(); out.push('allowed')} catch (e) {out.push('blocked')} return [...out, window.__x || 0]}""")
    check(leaks == ["blocked", "blocked", 0], "The page can't run injected scripts or send data to another site", leaks)
    page.errs.clear()   # the two blocked attempts above are reported here on purpose
    return page


SCENARIOS = [server_error, two_devices, live, long_history, full_phone, sign_out, no_signal, weak_signal, headers]


async def main():
    async def run(fn):
        site = Site()
        try:
            page = await fn(browser, site)
            check(not page.errs, f"No JavaScript errors ({fn.__name__})", page.errs)
            await page.context.close()
        except Exception as e:
            check(False, f"{fn.__name__} ran to the end", str(e)[:600])
        site.shutdown()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        await asyncio.gather(*(run(fn) for fn in SCENARIOS))
        await browser.close()
    bad = [n for ok, n in RESULTS if not ok]
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as f:
            f.write("\n".join(["### Saving, syncing and offline", ""] + [f"- {'✅' if ok else '❌'} {n}" for ok, n in RESULTS]) + "\n")
    print(f"{len(bad)} failed" if bad else "Sync test passed")
    sys.exit(1 if bad else 0)


asyncio.run(main())
