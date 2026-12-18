"""Coaching logic scenarios: targets, stalls, back-offs and other rules, checked against made-up training histories.
Each scenario builds a history in the page and calls the app's own functions, so the rules in docs/EVIDENCE.md are
tested the way the app applies them. Runs against tests/mock-supabase.js, like smoke.py."""
import asyncio, json, os, pathlib, sys
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK = (ROOT / "tests" / "mock-supabase.js").read_text()
URL = (ROOT / "index.html").as_uri()
RESULTS = []

PROGRAM = {"days": {"a": {"t": "A", "ex": [
    {"n": "Smith bench press", "s": 3, "r": "6-10", "rest": 150},
    {"n": "Chest press machine", "s": 3, "r": "8-12", "rest": 120},
    {"n": "Dips", "s": 3, "r": "10-15", "rest": 120},
    {"n": "Cable lateral raise", "s": 3, "r": "12-20", "rest": 90}]}},
    "order": ["a"], "sched": ["a"] * 7}

# Helpers available to every scenario: D(n) is n days ago, set_history(name, [[daysAgo, [[w, r], ...], extra], ...])
# replaces the workouts with one exercise per session, and tgt(name) is today's target and hint for that lift.
HELPERS = """
window.D=n=>addDays(today(),-n);
window.set_history=(rows,clear=true)=>{if(clear)S.workouts={};for(const [n,name,sets,extra] of rows){const id=D(n)+'_a',w=S.workouts[id]||(S.workouts[id]={date:D(n),prog:'a',title:'A',done:true,updated:n,ex:[]});
  w.ex.push({n:name,s:sets.length,r:'8-12',rest:120,sets:sets.map(([w,r])=>({w,r,d:true}))});if(extra)Object.assign(w,extra)}};
window.tgt=name=>{const pe=progEx(name),ex=Object.assign({},pe),last=lastFor(name,today()),st=stallOf(name);const t=targetFor(last,ex,st);
  return {t:t&&t.map(x=>[x.w,x.r,!!x.add]),text:t?targetText(t,name):null,hint:hint(last,ex,st).replace(/<[^>]+>/g,''),stall:st}};
0;
"""


def check(ok, name):
    RESULTS.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name)
    if not ok:
        raise AssertionError(name)


def write_summary():
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as f:
            f.write("\n".join(["### Coaching logic", ""] + [f"- {'✅' if ok else '❌'} {n}" for ok, n in RESULTS]) + "\n")


async def main():
    errors = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={"width": 390, "height": 844})
        seed = {"settings/main": {"cal": 2750, "pro": 160, "goal": 173, "program": PROGRAM}}
        await ctx.add_init_script(f"if(!sessionStorage.getItem('mockdocs'))sessionStorage.setItem('mockdocs',{json.dumps(json.dumps(seed))})")
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.route("**/vendor/supabase.js", lambda r: r.fulfill(body=MOCK, content_type="text/javascript"))
        await page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
        await page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
        await page.goto(URL)
        await page.fill("#lem", "test@example.com"); await page.fill("#lpw", "pw12345678"); await page.click("#lbtn")
        await page.wait_for_function("() => S.loaded && typeof stallOf === 'function'", timeout=10000)
        await page.evaluate(HELPERS)
        run = lambda js: page.evaluate("(()=>{" + js + "})()")

        # ---- progress and stalls (double progression: reps and weight both count) ----
        r = await run("""set_history([[35,'Chest press machine',[[150,12],[150,10],[150,8]]],[28,'Chest press machine',[[150,12],[150,11],[150,8]]],
            [21,'Chest press machine',[[150,12],[150,11],[150,9]]],[14,'Chest press machine',[[150,12],[150,12],[150,9]]],[7,'Chest press machine',[[150,12],[150,12],[150,10]]]]);
            return tgt('Chest press machine')""")
        check(r["stall"] is None and r["t"][2] == [150, 11, False],
              "More reps on later sets at the same weight is progress, not a stall (the first set was already at the top)")

        r = await run("""set_history([[28,'Chest press machine',[[150,12],[150,12],[150,12]]],[21,'Chest press machine',[[155,8],[155,8],[155,8]]],
            [14,'Chest press machine',[[155,9],[155,8],[155,8]]],[7,'Chest press machine',[[155,9],[155,9],[155,8]]]]);return tgt('Chest press machine')""")
        check(r["stall"] is None, "Going up in weight and starting again at the bottom of the range isn't a stall")

        r = await run("""set_history([[42,'Chest press machine',[[150,12],[150,11],[150,9]]],[35,'Chest press machine',[[150,12],[150,10],[150,8]]],
            [28,'Chest press machine',[[150,11],[150,11],[150,9]]],[21,'Chest press machine',[[150,12],[150,11],[150,8]]]]);return tgt('Chest press machine')""")
        check(r["stall"] and r["stall"]["since"] == await page.evaluate("D(42)") and r["t"] == [[135, 12, False]] * 3 and "10% lighter" in r["hint"],
              "3 sessions over 2+ weeks without beating the best reps at that weight is a stall: about 10% off in whole jumps, top of the range")

        r = await run("""set_history([[42,'Chest press machine',[[150,12],[150,11],[150,9]]],[35,'Chest press machine',[[150,12],[150,10],[150,8]]],
            [28,'Chest press machine',[[150,11],[150,11],[150,9]]],[21,'Chest press machine',[[150,12],[150,11],[150,8]]],[14,'Chest press machine',[[135,12],[135,11],[135,10]]]]);
            return tgt('Chest press machine')""")
        check(r["stall"] is None and r["t"][0] == [135, 12, False] and r["t"][1] == [135, 12, False] and r["t"][2] == [135, 10, False],
              "After the back-off session the count starts over: targets build back up from the lighter weight instead of dropping again")

        r = await run("""set_history([[42,'Smith bench press',[[205,8],[205,7],[205,5]]],[35,'Smith bench press',[[205,7],[205,5],[205,4]]],
            [28,'Smith bench press',[[205,6],[205,6],[205,5]]],[14,'Smith bench press',[[205,5],[205,5],[205,5]]]]);return tgt('Smith bench press')""")
        check(r["t"] == [[185, 10, False]] * 3, "A stalled Smith lift backs off in 10 lb steps (a 5 on each side): 205 to 185")

        r = await run("""set_history([[42,'Cable lateral raise',[[12.5,20],[12.5,15],[12.5,12]]],[35,'Cable lateral raise',[[12.5,18],[12.5,15],[12.5,12]]],
            [28,'Cable lateral raise',[[12.5,18],[12.5,14],[12.5,12]]],[21,'Cable lateral raise',[[12.5,17],[12.5,14],[12.5,12]]]]);return tgt('Cable lateral raise')""")
        check(r["stall"] and r["t"][0] == [12.5, 18, False] and "beat one set by a rep" in r["hint"],
              "A light lift where one jump would take off more than 20% keeps its weight when stalled and aims for one more rep")

        r = await run("""set_history([[42,'Chest press machine',[[150,12],[150,11],[150,9]]],[35,'Chest press machine',[[150,12],[150,10],[150,8]]],
            [28,'Chest press machine',[[150,11],[150,11],[150,9]]],[21,'Chest press machine',[[150,12],[150,11],[150,8]]]]);
            S.workouts[D(28)+'_a'].off='light';S.workouts[D(21)+'_a'].off='sets';return tgt('Chest press machine')""")
        check(r["stall"] is None, "Off days don't count toward a stall")

        r = await run("""set_history([[42,'Chest press machine',[[150,12],[150,11],[150,9]]],[35,'Chest press machine',[[150,12],[150,10],[150,8]]],
            [28,'Chest press machine',[[150,11],[150,11],[150,9]]],[21,'Chest press machine',[[140,15],[140,14],[140,13]]]]);return tgt('Chest press machine')""")
        check(r["stall"] is None, "A new best estimated 1-rep max counts as progress, even at a lighter weight")

        # ---- going up ----
        r = await run("""set_history([[7,'Cable lateral raise',[[12.5,20],[12.5,20],[12.5,20],[10,12]]]]);return tgt('Cable lateral raise')""")
        check(r["t"][0] == [17.5, 12, False], "A drop set after the planned sets doesn't stop the weight going up")

        r = await run("""set_history([[7,'Dips',[['',15],['',15],['',15]]]]);return tgt('Dips')""")
        check(r["t"][0] == [5, 10, True] and r["text"].startswith("BW+5 ×") and "add 5 lbs" in r["hint"],
              "A bodyweight lift at the top of its range adds its first weight, shown as BW+5")

        r = await run("""set_history([[7,'Dips',[[5,12],[5,11],[5,10]]]]);return tgt('Dips')""")
        check(r["text"].startswith("BW+5 ×"), "Added weight on a bodyweight lift reads as BW+5, not 5")

        r = await run("""set_history([[35,'Dips',[['',18],['',14]]],[28,'Dips',[['',14],['',12],['',12]]],[21,'Dips',[['',15],['',15],['',14]]],[7,'Dips',[['',15],['',15],['',15]]]]);
            return tgt('Dips')""")
        check(r["stall"] is None, "Every planned set at the top of the range isn't a stall: the next step is more weight")

        await browser.close()
    write_summary()
    if errors:
        print("Page errors:", *errors, sep="\n  "); sys.exit(1)
    print("Logic scenarios passed")

try:
    asyncio.run(main())
except AssertionError:
    write_summary()
    sys.exit(1)
