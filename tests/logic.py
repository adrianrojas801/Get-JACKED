"""Coaching logic scenarios: targets, stalls, back-offs and other rules, checked against made-up training histories.
Each scenario builds a history in the page and calls the app's own functions, so the rules in docs/EVIDENCE.md are
tested the way the app applies them. Runs against tests/mock-supabase.js, like smoke.py."""
import asyncio, json, os, pathlib, sys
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


def check(ok, name, got=None):
    RESULTS.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name + (f"\n      {got}" if not ok and got is not None else ""))
    if not ok:
        raise AssertionError(name)


def write_summary():
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as f:
            f.write("\n".join(["### Coaching logic", ""] + [f"- {'✅' if ok else '❌'} {n}" for ok, n in RESULTS]) + "\n")


WEEK_PROGRAM = {"days": {
    "push": {"t": "Push", "ex": [{"n": "Smith bench press", "s": 6, "r": "6-10", "rest": 150}, {"n": "Cable lateral raise", "s": 4, "r": "12-20", "rest": 90}, {"n": "Triceps pushdown", "s": 3, "r": "10-15", "rest": 90}]},
    "pull": {"t": "Pull", "ex": [{"n": "Lat pulldown", "s": 4, "r": "8-12", "rest": 120}, {"n": "Seated cable row", "s": 4, "r": "8-12", "rest": 120}]},
    "legs": {"t": "Legs", "ex": [{"n": "Hack squat", "s": 5, "r": "8-12", "rest": 150}, {"n": "Leg curl", "s": 4, "r": "10-15", "rest": 90}, {"n": "Smith RDL", "s": 4, "r": "8-12", "rest": 150}]},
    "upper": {"t": "Chest + back", "ex": [{"n": "Chest press machine", "s": 5, "r": "8-12", "rest": 120}, {"n": "Lat pulldown", "s": 3, "r": "8-12", "rest": 120}]},
    "arms": {"t": "Arms + shoulders", "ex": [{"n": "Cable lateral raise", "s": 6, "r": "12-20", "rest": 90}, {"n": "Incline DB curl", "s": 6, "r": "8-12", "rest": 90}, {"n": "Triceps pushdown", "s": 6, "r": "10-15", "rest": 90}]}},
    "order": ["push", "pull", "legs", "upper", "arms"]}

# did([[date, key], ...]) logs those workouts at the program's sets (10 reps at 100 lbs, or `w` lbs), and
# weeks(n, skip) does the whole plan for the n weeks before today, leaving out what skip(key, weeksAgo) says.
WEEK_HELPERS = """
window.did=(rows,clear=true)=>{if(clear)S.workouts={};for(const [d,k,ok=true,w=100] of rows)S.workouts[d+'_'+k]={date:d,prog:k,title:k,done:true,updated:1,
  ex:((PROG().days[k]||{}).ex||[{n:'Old lift',s:3,r:'8-12',rest:90}]).map(e=>({...e,sets:Array.from({length:e.s},()=>({w,r:ok?10:'',d:ok}))}))}};
window.weeks=(n,skip=()=>false,lift=()=>100)=>{S.workouts={};for(let i=n*7;i>=1;i--){const d=addDays(today(),-i),k=weekdayOn(d),w=Math.floor((i-1)/7);if(k!=='rest'&&!skip(k,w))did([[d,k,true,lift(w,k)]],false)}};
window.food=(c,p,n=28)=>{for(let i=1;i<=n;i++){const k=addDays(today(),-i);S.days[k]=Object.assign({date:k},S.days[k],{food:[{n:'x',c,p,q:1}]})}};
window.scale=(rate,n=28,base=165)=>{for(let i=n;i>=1;i--){const k=addDays(today(),-i);S.days[k]=Object.assign({date:k,food:[]},S.days[k],{weight:+(base+rate*(n-i)/7+[0.6,-0.5,0.2,-0.7,0.4,0,-0.1][i%7]).toFixed(1)})}};
window.text=h=>{const d=document.createElement('div');d.innerHTML=h;return d.textContent.replace(/\\s+/g,' ')};
0;
"""


async def flow_and_physique(browser, cases, errors):
    ctx = await browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    await ctx.clock.set_fixed_time("2026-11-18T09:00:00")
    seed = {"settings/main": {"cal": 2750, "pro": 160, "goal": 175, "since": "2026-08-01", "profile": {"goal": "bulk", "weight": 165}, "focus": ["chest", "sdelt", "biceps"],
                              "program": {**WEEK_PROGRAM, "sched": cases["sched"]}}}
    await ctx.add_init_script(f"if(!sessionStorage.getItem('mockdocs'))sessionStorage.setItem('mockdocs',{json.dumps(json.dumps(seed))})")
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(URL)
    await page.fill("#lem", "test@example.com"); await page.fill("#lpw", "pw12345678"); await page.click("#lbtn")
    await page.wait_for_function("() => S.loaded && typeof goalCard === 'function'", timeout=10000)
    await page.evaluate(WEEK_HELPERS)
    base = "S.days={};S.workouts={};S.settings=clone(window.__base);S.wp=null;LS.del(lsKey('wp'));"
    await page.evaluate("window.__base=clone(S.settings);0")
    run = lambda js: page.evaluate("(()=>{" + base + js + "})()")

    got = await page.evaluate("cs=>cs.map(c=>lineUp(c.week,c.done,c.start))", cases["line"])
    bad = [c["name"] for c, q in zip(cases["line"], got) if q != c["q"]]
    check(not bad, f"Next in line: right on {len(cases['line'])} cases the database is also held to" + "".join(f" [{b}]" for b in bad))
    bad = []
    for c in cases["day"]:
        await page.clock.set_fixed_time(c["today"] + "T09:00:00")
        if await run(f"if({json.dumps(c['flow'])})S.settings.flow={json.dumps(c['flow'])};did({json.dumps(c['done'])});return schedOn(today())") != c["plan"]:
            bad.append(c["name"])
    check(not bad, f"Today's session: right on {len(cases['day'])} cases the database is also held to" + "".join(f" [{b}]" for b in bad))
    await page.clock.set_fixed_time("2026-11-18T09:00:00")

    r = await run("weeks(2,(k,w)=>w===0&&k==='pull');const off=[0,1,2,3,4].map(i=>schedOn(addDays(today(),i)));S.settings.flow=today();return [off,[0,1,2,3,4,5].map(i=>schedOn(addDays(today(),i)))]")
    check(r == [["legs", "upper", "arms", "rest", "push"], ["pull", "legs", "upper", "rest", "arms", "push"]],
          "With carry-over on, a missed session is next and the days ahead follow in order; without it the split stays as it is")

    r = await run("did([[today(),'legs']]);const off=text(flowRow());S.settings.flow=today();return [off,text(flowRow()),schedOn(addDays(today(),1))]")
    check("Next in line" not in r[0] and "Next in line: Chest + back, Arms + shoulders and Push" in r[1] and r[2] == "upper",
          "After today's workout, next in line is tomorrow's, and the switch works with carry-over off too", r)

    # Wednesday, Monday's pull missed: offer carry-over. A rest day: offer to make it up. A week off: nothing.
    r = await run("""weeks(4,(k,w)=>w===0&&k==='pull');const wed=text(behindCard());S.settings.skipSug={flow:weekStart(today())};const no=behindCard();
        weeks(4,(k,w)=>w===0);const gone=behindCard();weeks(4);return [wed,no,gone,behindCard()]""")
    check("Pull was missed" in r[0] and "Today becomes Pull" in r[0] and r[1:] == ["", "", ""], "Right after a miss it offers carry-over, and says nothing after a full week, a whole week off or Not now")
    await page.clock.set_fixed_time("2026-11-17T09:00:00")
    r = await run("""weeks(4,(k,w)=>w===0&&k==='arms');const rest=text(behindCard());S.settings.flow='2026-11-01';const flow=text(behindCard());
        weeks(4,(k,w)=>w===0&&(k==='legs'||k==='arms'));delete S.settings.flow;return [rest,flow,missedLately()]""")
    check("Make up Arms + shoulders today?" in r[0] and "sets for your focus muscles" in r[0] and "next in line" in r[1] and r[2] == ["arms", "legs"],
          "On a rest day it offers a missed session, the one with the most focus-muscle work first")
    await page.clock.set_fixed_time("2026-11-18T09:00:00")
    r = await run("weeks(4,(k,w)=>k==='arms'&&w!==2);const a=flowIdea();weeks(4,(k,w)=>k==='arms'&&w===2);const b=flowIdea();weeks(4,(k,w)=>k==='arms'&&w!==2);S.settings.flow=today();return [a&&a.why,b,flowIdea()]")
    check("got done 1 of the last 4 times" in r[0] and r[1:] == [None, None], "A session that keeps getting missed suggests carry-over; one miss, or having it on already, doesn't")

    fix = "const t=fixFirst(levers());return t&&[t.k,text(t.fix)]"
    check(await run("weeks(4);food(2750,160);scale(0.4);" + fix) is None, "Everything on plan: nothing to fix")
    r = await run("weeks(4,k=>k==='arms');food(2650,155);scale(0.4);" + fix)
    check(r[0] == "train" and "Arms + shoulders got done 0 of 4 times" in r[1], "Fix first: missed workouts, naming the one missed most")
    r = await run("weeks(4);food(2300,130);scale(-0.4);" + fix)
    check(r[0] == "cal" and "Eat about 450 more a day" in r[1], "Fix first: calories, when eating well under target and not gaining")
    r = await run("weeks(4);food(2300,160);scale(0.4);" + fix)
    check(r is None, "Eating under target isn't a problem while the weight is going up as planned")
    r = await run("weeks(4);food(2750,90);scale(0.4);" + fix)
    check(r[0] == "pro" and "70 g more protein" in r[1], "Fix first: protein, when it's under about 0.7 g per lb")
    r = await run("weeks(4);food(2750,160);scale(0.4);for(let i=1;i<=14;i++)S.days[D7(i)].sleep=5.5;".replace("D7(i)", "addDays(today(),-i)") + fix)
    check(r[0] == "sleep" and "earlier" in r[1], "Fix first: sleep, when training and food are on plan")
    r = await run("S.settings.since=addDays(today(),-7);weeks(1);food(1500,60,7);return levers()")
    check(r == [], "It waits for 2 weeks of logs before judging anything")

    r = await run("weeks(8,(k,w)=>k==='legs'&&w<4,(w,k)=>k==='push'||k==='upper'?100+(8-w)*2:100);return Object.fromEntries(areas().map(a=>[a.k,[a.say,a.focus,a.gain]]))")
    check(r["chest"][0] == "getting stronger" and r["chest"][2] > 3 and r["back"][0] in ("holding", "getting stronger") and r["legs"][0] == "missed workouts" and r["chest"][1] and not r["legs"][1],
          "Body parts: stronger lifts, held lifts and missed sessions each read as what they are")
    r = await run("""food(2750,160);scale(0.4);weeks(8,(k,w)=>w<=1&&k==='push');const a=[text(musclesCard(today())),text(checkinCard(true))];S.settings.focus=['abs'];return [...a,text(musclesCard(today())),text(checkinCard(true))]""")
    check("Your plan has enough" in r[0] and "from missed workouts" in r[1] and "in Plan" not in r[1].split("This week")[1].split("suggested")[0]
          and "Add a few in Plan" in r[2] and "Add a few sets for abs in Plan" in r[3],
          "Under 10 sets for a focus muscle: it says whether that's the plan or missed workouts", r)
    r = await run("weeks(8);S.settings.focus=['abs'];const a=areas()[0];return [a.k,a.say]")
    check(r == ["abs", "needs more sets in the plan"], "A focus muscle the plan barely trains says the plan is what to change")

    tape = "const m=(n,o)=>{const k=addDays(today(),-n);S.days[k]=Object.assign({date:k,food:[]},S.days[k],o)};m(60,{arm:14.5,waist:32});m(3,{arm:15,waist:32.5});"
    r = await run(tape + "S.settings.tape={arm:15.5,waist:33};const a=text(tapeRows());S.settings.tape={arm:15,waist:32};return [a,text(tapeRows()),[tapeIdea('arm',15),tapeIdea('waist',32.5),tapeIdea('chest',40)]]")
    check('goal 15.5"' in r[0] and 'under 33"' in r[0] and '15" ✓' in r[1] and 'over 32"' in r[1], "Tape goals: how far the arms have to go, and the waist as a limit on a bulk")
    check(r[2] == [15.5, 33.5, 41.5], "Suggested tape goals start about 3.5% up, with an inch of room on the waist")

    r = await run("""const at=(waist,rate)=>{S.days={};scale(rate,42,160);for(const [n,v] of [[40,32],[3,waist]]){const k=addDays(today(),-n);S.days[k]=Object.assign({},S.days[k],{waist:v})}return text(waistNote())};
        return [at(32.25,0.5),at(33,0.5),at(32.25,0.1),at(33,0.1)]""")
    check("clean bulk" in r[0] and 'up 1" for' in r[1] and r[2:] == ["", ""], "Waist check on a bulk: a quarter inch is fine, an inch for 3 lbs isn't, and it needs 2 lbs gained to judge", r)

    r = await run("scale(0.4);const a=road();S.settings.profile={goal:'cut'};S.settings.goal=155;const b=road();S.settings.profile={goal:'maintain'};return [a,b,road()]")
    check(len(r[0]) == 3 and "at your current pace" in r[0][0][1] and "Mini-cut to about 166 lbs" == r[0][1][0] and "2027" in r[0][0][1] and "lbs a week" in r[1][0][1] and r[2] == [],
          "The road ahead uses your pace when it's in range, else the goal's pace, and stays quiet on maintenance")
    r = await run("did([[addDays(today(),-3),'pull',true,100]]);const m=milestone('Lat pulldown'),b=e1rm(100,10);return [m.w%5,m.r,e1rm(m.w,m.r)/b,milestone('Hack squat')]")
    check(r[0] == 0 and r[1] == 10 and 1.04 < r[2] < 1.12 and r[3] is None, "A lift's next milestone is about 5% over its best, at a weight that exists")
    r = await run("const d={date:today(),food:[{n:'x',c:1800,p:170,q:1}]};const a=text(foodIdea(d,T()));S.settings.profile={goal:'cut'};return [a,foodIdea(d,T())]")
    check("still need the calories" in r[0] and r[1] == "", "Protein done but calories short: a food idea on a bulk, nothing on a cut")
    await ctx.close()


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

        # ---- a lift on two days is tracked day by day (done fresh on one, after another press on the other) ----
        r = await run("""const keep=clone(S.settings);S.settings=Object.assign(clone(keep),{program:{days:{
              push:{t:'Push',ex:[{n:'Incline Smith press',s:4,r:'6-10',rest:150}]},
              upper:{t:'Chest + back',ex:[{n:'Smith bench press',s:3,r:'6-10',rest:150},{n:'Incline Smith press',s:3,r:'6-10',rest:150}]}},
              order:['push','upper'],sched:['push','rest','rest','upper','rest','rest','rest']}});
            const put=(n,prog,reps,w=165)=>{S.workouts[D(n)+'_'+prog]={date:D(n),prog,title:prog,done:true,updated:n,ex:[{n:'Incline Smith press',s:reps.length,r:'6-10',rest:150,sets:reps.map(r=>({w,r,d:true}))}]}};
            S.workouts={};put(29,'upper',[7,6,5]);put(25,'push',[8,7,7,6]);put(22,'upper',[7,6,6]);put(18,'push',[8,8,7,6]);put(15,'upper',[7,7,6]);put(11,'push',[9,8,7,7]);put(8,'upper',[8,7,6]);put(4,'push',[9,8,8,7]);
            const tg=prog=>{const w={date:today(),prog,ex:[]},pe=dayEx('Incline Smith press',prog),e=Object.assign({},pe,{sets:Array.from({length:pe.s},()=>({w:'',r:''}))});const o=targetOf(w,'x',e);return {last:o.last&&o.last.date,t:o.tg&&o.tg.map(x=>x.r),stall:!!o.stall}};
            const out={push:tg('push'),upper:tg('upper')};
            S.workouts={};put(29,'upper',[7,6,6]);put(25,'push',[8,7,7,6]);put(22,'upper',[7,6,6]);put(18,'push',[8,8,7,6]);put(15,'upper',[7,6,6]);put(11,'push',[9,8,7,7]);put(8,'upper',[7,6,6]);put(4,'push',[9,8,8,7]);
            out.all=stallOf('Incline Smith press');out.upStall=stallOf('Incline Smith press',today(),undefined,'upper');out.upTg=tg('upper');
            S.workouts={};put(25,'push',[8,7,7,6]);put(18,'push',[8,8,7,6]);out.first=tg('upper');
            S.workouts={};put(32,'push',[8,7,7,6]);put(29,'upper',[7,6,6]);put(25,'push',[8,7,7,6]);put(22,'upper',[7,6,6]);put(18,'push',[8,7,7,6]);put(15,'upper',[7,6,6]);put(11,'push',[8,7,7,6]);put(8,'upper',[7,6,6]);put(4,'push',[8,7,7,6]);
            out.both=stallOf('Incline Smith press');out.next=stallNext('Incline Smith press');
            S.settings=keep;S.workouts={};return out""")
        check(r["upper"]["last"] == await page.evaluate("D(8)") and r["upper"]["t"] == [9, 7, 6] and not r["upper"]["stall"],
              "A lift on two days aims from its last session on the same day: after flat bench it's compared with last time after flat bench")
        check(r["push"]["last"] == await page.evaluate("D(4)") and r["push"]["t"][:2] == [10, 8], "On the day it's done fresh, it aims from the last fresh session")
        check(r["upStall"] is not None and r["all"] is None and r["upTg"]["stall"],
              "Flat on one day but moving on the other isn't a stall overall (the day it's flat on still shows it)")
        check(r["first"]["last"] == await page.evaluate("D(18)"), "The first time a lift is done on a new day, it aims from its other sessions")
        check(r["both"] is not None and r["next"] is not None, "Flat on both days is a stall, and Progress still says what to do next")

        # ---- progress and stalls (double progression: reps and weight both count) ----
        r = await run("""set_history([[35,'Chest press machine',[[150,12],[150,10],[150,8]]],[28,'Chest press machine',[[150,12],[150,11],[150,8]]],
            [21,'Chest press machine',[[150,12],[150,11],[150,9]]],[14,'Chest press machine',[[150,12],[150,12],[150,9]]],[7,'Chest press machine',[[150,12],[150,12],[150,10]]]]);
            return tgt('Chest press machine')""")
        check(r["stall"] is None, "More reps on later sets at the same weight is progress, not a stall (the first set was already at the top)")
        check(r["t"] == [[155, 8, False], [155, 8, False], [150, 10, False]] and r["hint"] == "+5 lbs on sets 1 and 2",
              "Sets at the top of the range two sessions in a row go up on their own; the set that lags repeats its last weight and reps")

        r = await run("""const cp=(d,r)=>[d,'Chest press machine',r];set_history([cp(14,[[150,12],[150,10],[150,8]]),cp(7,[[150,11],[150,11],[150,8]])]);const once=tgt('Chest press machine');
            set_history([cp(14,[[150,12],[150,11],[150,8]]),cp(7,[[155,8],[150,11],[150,8]])]);const after=tgt('Chest press machine');
            set_history([cp(14,[[150,11],[150,12],[150,8]]),cp(7,[[150,11],[150,12],[150,8]])]);const later=tgt('Chest press machine');
            set_history([cp(21,[[155,12],[150,10],[150,8]]),cp(7,[[155,12],[150,12],[150,12]])]);return [once,after,later,tgt('Chest press machine')]""")
        check(r[0]["t"][0] == [150, 12, False] and r[0]["hint"] == "+1 rep", "One session at the top isn't enough for a set to go up on its own")
        check(r[1]["t"] == [[155, 9, False], [150, 11, False], [150, 8, False]] and r[1]["stall"] is None, "After a set went up on its own, the next target builds on each set's own weight")
        check(r[2]["t"][0] == [150, 12, False] and r[2]["t"][1][0] == 150, "Only the first sets go up on their own, never one after a set that isn't there yet")
        check(r[3]["t"] == [[160, 8, False], [155, 8, False], [155, 8, False]], "When every set is at the top, each one goes up from its own weight")

        r = await run("""const cp=(d,r)=>[d,'Chest press machine',r];set_history([cp(35,[[150,12],[150,11],[150,8]]),cp(28,[[155,8],[150,11],[150,8]]),cp(21,[[155,8],[150,12],[150,8]]),
            cp(14,[[155,8],[150,12],[150,9]]),cp(7,[[155,8],[150,12],[150,10]])]);return tgt('Chest press machine')""")
        check(r["stall"] is None, "With different weights on each set, more reps on the later sets still counts as progress")

        r = await run("""const b=(d,r)=>[d,'Smith bench press',r.map(x=>[205,x])];set_history([b(21,[8,7,5]),b(14,[7,5,4]),b(7,[5,5,5])]);const dn=tgt('Smith bench press');
            set_history([b(21,[8,7,5]),b(14,[7,5,4])]);const one=tgt('Smith bench press');set_history([b(21,[8,7,5]),b(14,[7,5,4]),b(7,[8,6,5])]);return [dn,one,tgt('Smith bench press')]""")
        check(r[0]["t"] == [[185, 10, False]] * 3 and r[0]["hint"].startswith("Down 2 sessions in a row"), "Two sessions in a row well under the last good one is a stall right away, without waiting for a third")
        check(r[1]["stall"] is None and r[2]["stall"] is None, "One bad session, or a bad one and a recovery, isn't")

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
        check(r["t"][0] == [15, 12, False], "A drop set after the planned sets doesn't stop the weight going up")

        r = await run("""const cl=(d,w,r)=>[d,'Cable lateral raise',[[w,r],[w,r],[w,r]]];set_history([cl(7,12.5,20)]);const big=tgt('Cable lateral raise');
            set_history([cl(14,10,20),cl(7,12.5,20)]);const small=tgt('Cable lateral raise');set_history([cl(14,12,20),cl(7,12.5,20)]);const same=tgt('Cable lateral raise');
            const cp=(d,w)=>[d,'Chest press machine',[[w,12],[w,12],[w,12]]];set_history([cp(14,147.5),cp(7,150)]);const heavy=tgt('Chest press machine');
            progEx('Cable lateral raise').inc=5;set_history([cl(14,10,20),cl(7,12.5,20)]);const own=tgt('Cable lateral raise');delete progEx('Cable lateral raise').inc;
            return [big,small,same,heavy,own].map(x=>x.t[0][0]).concat(small.hint)""")
        check(r == [17.5, 15, 17.5, 155, 17.5, "+2.5 lbs"],
              "A light lift goes up by the smaller step you've logged on it when 5 lbs is over 10%; heavier lifts and a jump you set yourself don't change")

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
        check("+3%" in r and "same lifts" in r, "The finish summary compares volume on the lifts done both times, so skipping one isn't a big drop")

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
        r = await tr(eat + "set_weights(-0.4);eat(2300)")
        check(r["adj"] == 0 and "averaged 2,300 cal, 450 under your 2,750 target" in r["text"], "Bulk: losing weight while eating well under the target says to hit the target, not raise it")
        r = await tr(eat + "set_weights(-0.4);eat(2700)")
        check(r["adj"] == 150, "Bulk: losing weight on what the target says does raise it")
        r = await tr(eat + "set_weights(-0.4);eat(3100)")
        check(r["adj"] == 150, "Bulk: losing weight while eating over the target raises it too")
        r = await tr(eat + "set_weights(1.3);eat(3200)")
        check(r["adj"] == 0 and "450 over your 2,750 target" in r["text"], "Bulk: gaining too fast while eating over the target says to get back to it first")
        r = await tr(eat + "set_weights(-0.4);eat(2300,2)")
        check(r["adj"] == 150, "With food logged on under 60% of the days the average isn't used")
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

        # ---- missed workouts, what to fix first, the goal physique ----
        # A page whose clock says Wednesday 18 Nov 2026, with a Sun push, Mon pull, Wed legs, Thu upper, Fri arms program.
        cases = json.loads((pathlib.Path(__file__).parent / "flow_cases.json").read_text())
        await flow_and_physique(browser, cases, errors)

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
