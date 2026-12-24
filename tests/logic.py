"""Coaching logic scenarios: targets, stalls, back-offs and other rules, checked against made-up training histories.
Each scenario builds a history in the page and calls the app's own functions, so the rules in docs/EVIDENCE.md are
tested the way the app applies them. Runs against tests/mock-supabase.js, like smoke.py."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
from webapp import Site

URL = Site().url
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
// Weigh-ins every day but Sunday for `days` days: base + rate per week, plus repeatable swings of about ±0.8 lb.
window.set_weights=(rate,days=28,base=165,spike=0)=>{S.days={};let x=7;const rnd=()=>{x=(x*16807)%2147483647;return x/2147483647-0.5};
  for(let i=days-1;i>=0;i--){const k=D(i);if(parseKey(k).getDay()===0)continue;S.days[k]={date:k,food:[],weight:+(base+rate*(days-1-i)/7+rnd()*2.4+(i<3?spike:0)).toFixed(1)}}};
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
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
        seed = {"settings/main": {"cal": 2750, "pro": 160, "goal": 173, "program": PROGRAM}}
        await ctx.add_init_script(f"if(!sessionStorage.getItem('mockdocs'))sessionStorage.setItem('mockdocs',{json.dumps(json.dumps(seed))})")
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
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

        r = await run("""const cp=(d,w,r)=>[d,'Chest press machine',r.map(x=>[w,x])],cl=(d,r)=>[d,'Cable lateral raise',r.map(x=>[12.5,x])];
            const stuck=[cp(42,150,[12,11,9]),cp(35,150,[12,10,8]),cp(28,150,[11,11,9]),cp(21,150,[12,11,8])];set_history(stuck);const a=stallNext('Chest press machine');
            set_history([...stuck,cp(14,135,[12,11,10])]);const b=stallNext('Chest press machine');
            set_history([cl(42,[20,15,12]),cl(35,[18,15,12]),cl(28,[18,14,12]),cl(21,[17,14,12])]);return [a,b,stallNext('Cable lateral raise')]""")
        check(r == [{"w": 135}, None, {"rep": True}], "Progress gives a stalled lift the same next step as its target: the lighter weight, or one more rep")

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

        # ---- swap preview ----
        r = await run("""const keep=clone(S.settings),sun=weekStart(addDays(today(),14));
            S.settings=Object.assign(clone(keep),{program:{days:{a:{t:'Chest + back',ex:[{n:'Seated cable row',s:3,r:'10-12',rest:90,ss:'A'},{n:'Pec deck',s:3,r:'12-15',rest:60,ss:'A'}]},
              b:{t:'Pull',ex:[{n:'Single-arm seated row',s:4,r:'8-10',rest:120}]}},order:['a','b'],sched:['a','rest','b','rest','rest','rest','rest']}});
            const w=getWorkout(sun,'a'),before=JSON.stringify([w,S.settings]),t=swapPreview(w,0,'Single-arm seated row').replace(/<br>/g,' ').replace(/<[^>]+>/g,'').replace(/&#39;/g,"'"),same=JSON.stringify([w,S.settings])===before;
            const t2=swapPreview(w,0,'__new');S.settings=keep;return {t,same,t2}""")
        check(r["same"] and "4 × 8-10, rest 2:00" in r["t"] and "Superset A off today" in r["t"] and "Seated cable row moves to Tuesday's Pull" in r["t"]
              and "Always: Single-arm seated row takes this spot in your program. Seated cable row moves to Pull." in r["t"] and "keeps this slot" in r["t2"],
              "Before a swap, one line says the sets, rest, superset and what moves where, and nothing changes yet")

        r = await run("""const keep=clone(S.settings),sun=weekStart(addDays(today(),14));
            S.settings=Object.assign(clone(keep),{program:{days:{a:{t:'Arms',ex:[{n:'Cable curl',s:3,r:'10-12',rest:90}]},
              b:{t:'Pull',ex:[{n:'Preacher curl machine',s:3,r:'10-12',rest:45,ss:'A'},{n:'Face pull',s:3,r:'12-15',rest:45,ss:'A'}]}},order:['a','b'],sched:['b','rest','a','rest','rest','rest','rest']}});
            const w=getWorkout(addDays(sun,2),'a');swapTo(w,0,'Preacher curl machine',false,true);const out=w.ex[0].rest;S.settings=keep;return out""")
        check(r == 90, "A lift swapped in from a superset doesn't keep the superset's short rest: it rests at least 1:30")

        # ---- program suggestions for someone lifting under a year ----
        r = await run("""const keep=clone(S.settings);S.workouts={};S.settings=Object.assign(clone(keep),{profile:{exp:'new',goal:'cut'},program:buildProgram({days:3,exp:'new'}),focus:['glutes','biceps','triceps','sdelt']});
            const sg=suggestions(),s2=clone(S.settings);sg.forEach(x=>x.apply(s2));
            const maxS=Math.max(...Object.values(s2.program.days).flatMap(d=>d.ex.map(e=>e.s))),maxEx=Math.max(...Object.values(s2.program.days).map(d=>d.ex.length));
            S.settings=keep;return {n:sg.length,maxS,maxEx,texts:sg.map(x=>x.text)}""")
        check(r["n"] > 0 and r["maxS"] <= 3 and r["maxEx"] <= 7,
              "Suggestions for someone lifting under a year keep to 3 sets an exercise and 7 exercises a day")

        # ---- week strip ----
        r = await run("""const keep=clone(S.settings);S.workouts={};S.days={};S.settings=Object.assign(clone(keep),{since:today(),program:Object.assign(clone(keep.program),{sched:['a','a','a','a','a','a','a']})});
            const h=weekStrip(today());S.settings=keep;return (h.match(/class="wd miss/g)||[]).length""")
        check(r == 0, "Days before you started aren't shown as missed workouts")

        # ---- workout summary ----
        r = await run("""set_history([[7,'Chest press machine',[[150,12],[150,12],[150,10]]],[7,'Cable lateral raise',[[12.5,15],[12.5,15],[12.5,15]]],[0,'Chest press machine',[[150,12],[150,12],[150,11]]]]);
            return summary(S.workouts[D(0)+'_a'],D(0)+'_a').replace(/<[^>]+>/g,' ')""")
        check("+3% vs" in r and "on the same lifts" in r, "The finish summary compares volume on the lifts done both times, so skipping one isn't a big drop")

        # ---- rest defaults ----
        r = await run("return Object.values(MOVES).flat().filter(([n,,rest])=>rest<90).map(x=>x[0])")
        check(r == [], "Every move the app adds or swaps in rests at least 90 seconds")
        r = await run("return [3,4,5,6].flatMap(d=>Object.values(buildProgram({days:d,exp:'exp'}).days).flatMap(x=>x.ex)).filter(e=>!e.ss&&e.rest<90).map(e=>e.n)")
        check(r == [], "Every generated program gives at least 90 seconds of rest outside supersets")

        # ---- bodyweight trend and calorie advice ----
        tr = lambda js: run(js + ";const t=weightTrend(today());return {ch:t.ch,ok:t.ok,adj:t.adj,text:t.text}")
        r = await tr("S.settings.profile={goal:'bulk'};delete S.settings.calAdj;delete S.settings.calAdjOn;set_weights(0.35)")
        check(r["adj"] == 0 and r["ok"] is not False and abs(r["ch"] - 0.35) < 0.3,
              "Bulk: gaining about 0.35 lb a week through normal daily swings gets no calorie change")
        r = await tr("set_weights(0.35,28,165,2.5)")
        check(r["adj"] == 0, "Bulk: a 2.5 lb water spike in the last few days doesn't trigger a calorie cut")
        # What they burn in a day: calories eaten, minus what the weight trend says was stored.
        burn = lambda js: run(js + ";return dailyBurn(today())")
        eat = "const eat=(c,skip=99,from=0)=>{for(let i=from;i<28;i++)if(i%skip)(S.days[D(i)]=S.days[D(i)]||{date:D(i)}).food=[{n:'x',c,p:100,q:1}]};"
        r = await burn(eat + "set_weights(0.5);eat(2800)")
        check(r and 2450 <= r["cal"] <= 2650 and 50 <= r["err"] <= 300, "Eating 2,800 and gaining half a pound a week means burning about 2,550")
        r = await burn(eat + "set_weights(-1);eat(2000)")
        check(r and 2400 <= r["cal"] <= 2600, "Eating 2,000 and losing a pound a week means burning about 2,500")
        full = await burn(eat + "set_weights(0);eat(2400,7)")
        half = await burn(eat + "set_weights(0);eat(2400,7);for(let i=0;i<28;i+=7)S.days[D(i)].food=[{n:'coffee',c:150,p:1,q:1}]")
        check(full and full == half, "Half-logged days are left out of the average instead of dragging it down")
        r = [await burn(eat + "set_weights(0);eat(2400,99,12)"), await burn(eat + "set_weights(0,10);eat(2400)")]
        check(r == [None, None], "With too few days of food or too few weigh-ins it says nothing")

        r = await tr("set_weights(-0.4)")
        check(r["adj"] == 150 and "Add about 150 cal" in r["text"], "Bulk: losing weight for 4 weeks adds 150 calories")
        r = await tr("set_weights(1.3)")
        check(r["adj"] == -150, "Bulk: gaining well over 0.5 lb a week cuts 150 calories")
        r = await tr("set_weights(-0.4);S.settings.calAdjOn=D(5);S.settings.calAdj=weekStart(D(5))")
        check(r["adj"] == 0 and "changed recently" in r["text"], "After a calorie change the trend starts over, so no new advice for 2 weeks")
        r = await tr("delete S.settings.calAdj;delete S.settings.calAdjOn;S.settings.profile={goal:'cut'};set_weights(-1.2)")
        check(r["adj"] == 0 and r["ok"] is not False, "Cut: losing about 0.7% of body weight a week gets no calorie change")
        r = await tr("set_weights(0)")
        check(r["adj"] == -150, "Cut: holding steady for 4 weeks takes 150 calories off")
        r = await tr("S.settings.profile={goal:'bulk'};S.days={};for(let i=0;i<5;i++)S.days[D(i)]={date:D(i),food:[],weight:165}")
        check(r["adj"] == 0 and r["ch"] is None and "2 weeks" in r["text"], "Under 2 weeks of weigh-ins: no trend and no advice yet")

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
