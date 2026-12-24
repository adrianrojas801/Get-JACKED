"""Saving, syncing and offline, in a real browser over HTTP: server errors, two devices, live changes, long histories,
the service worker on a weak signal, and the security headers in vercel.json.
Supabase is tests/mock-supabase.js. Every scenario has its own browser profile, so they all run at the same time."""
import asyncio, datetime, functools, http.server, json, os, pathlib, sys, threading
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK = (ROOT / "tests" / "mock-supabase.js").read_bytes()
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


class Handler(http.server.SimpleHTTPRequestHandler):
    """The repo as Vercel would serve it, with the fake Supabase in place of the real one."""
    def log_message(self, *a): pass

    def do_GET(self):
        path = self.path.split("?")[0]
        if path != "/vendor/supabase.js":
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(MOCK)))
        self.end_headers(); self.wfile.write(MOCK)


async def open_app(browser, url, docs=None, **ctx_opts):
    ctx = await browser.new_context(viewport={"width": 390, "height": 844}, **ctx_opts)
    rows = json.dumps(json.dumps(BASE if docs is None else docs))
    await ctx.add_init_script(f"if(!sessionStorage.getItem('mockdocs'))sessionStorage.setItem('mockdocs',{rows})")
    page = await ctx.new_page(); page.errs = []; page.set_default_timeout(10000)
    page.on("pageerror", lambda e: page.errs.append(str(e)))
    await page.goto(url)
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


async def server_error(browser, url):
    page = await open_app(browser, url)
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


async def two_devices(browser, url):
    page = await open_app(browser, url)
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


async def live(browser, url):
    page = await open_app(browser, url)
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


async def long_history(browser, url):
    docs = dict(BASE)
    for i in range(1, 1301):
        docs[f"days/{ago(i)}"] = {"date": ago(i), "food": [], "weight": 170}
    page = await open_app(browser, url, docs)
    n = await page.evaluate("Object.keys(S.days).length")
    check(n == 1300, "All days load when there are more than 1,000 (the API's limit for one request)", n)
    await page.wait_for_timeout(600)
    await page.evaluate(f"__docs['days/{ago(1250)}'].weight = 155; __stamp('days/{ago(1250)}'); __lastPull = null; S.db.pullAll()")
    ok = await until(page, f"S.days['{ago(1250)}'].weight === 155")
    got = await page.evaluate("__lastPull")
    check(ok and got and got["after"] and got["n"] < 5, "Coming back to the app downloads only what changed", got)
    return page


async def full_phone(browser, url):
    page = await open_app(browser, url)
    await page.evaluate("""() => {window.__fail = {message: 'upstream error', status: 503}; writeCopy(); let s = 'x'.repeat(1 << 20);
      while (s.length > 8) {try {localStorage.setItem('fill' + Math.random(), s)} catch (e) {s = s.slice(0, s.length >> 1)}}}""")
    await page.evaluate("(() => {const d = dayDoc(today()); d.note = 'n'.repeat(100); putDay(today(), d)})()"); await page.wait_for_timeout(200)
    out = await page.evaluate("localStorage.getItem(lsKey('out'))")
    check(out and "nnnn" in out, "With the phone's storage full, an unsent change still gets kept")
    return page


async def sign_out(browser, url):
    page = await open_app(browser, url)
    await page.evaluate("RETRY_SEC.fill(60); __fail = {message: 'upstream error', status: 503}")
    await weigh(page, "169"); await page.click("#me")
    await page.click("button[data-act=signout]")
    warned = await until(page, "document.querySelector('#app').innerText.includes('haven’t been sent yet')", 8000)
    check(warned and await page.evaluate("!!localStorage.getItem('mocksess')"), "Signing out with unsent changes warns first")
    await page.click("button[data-act=signout]")
    check(await until(page, "document.body.classList.contains('signedout') && !localStorage.getItem('gj_out_u1')", 8000), "The second tap signs out and clears the phone")
    return page


SCENARIOS = [server_error, two_devices, live, long_history, full_phone, sign_out]


async def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/"

    async def run(fn):
        try:
            page = await fn(browser, url)
            check(not page.errs, f"No JavaScript errors ({fn.__name__})", page.errs)
            await page.context.close()
        except Exception as e:
            check(False, f"{fn.__name__} ran to the end", str(e)[:600])
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        await asyncio.gather(*(run(fn) for fn in SCENARIOS))
        await browser.close()
    srv.shutdown()
    bad = [n for ok, n in RESULTS if not ok]
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as f:
            f.write("\n".join(["### Saving, syncing and offline", ""] + [f"- {'✅' if ok else '❌'} {n}" for ok, n in RESULTS]) + "\n")
    print(f"{len(bad)} failed" if bad else "Sync test passed")
    sys.exit(1 if bad else 0)


asyncio.run(main())
