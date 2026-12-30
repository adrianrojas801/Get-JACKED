"""Headless smoke test: sign-in, intake, program editor, account page, save, migration, reload.
Runs against tests/mock-supabase.js."""
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
from webapp import Site

URL = Site().url
RESULTS = []


def check(ok, name, got=None):
    """Record one checklist item; stop that part of the test on the first failure (and print what it got, if given)."""
    RESULTS.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name + (f"\n      {got}" if not ok and got is not None else ""))
    if not ok:
        raise AssertionError(name)


def write_summary(errors):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    lines = ["### Smoke test", ""] + [f"- {'✅' if ok else '❌'} {name}" for ok, name in RESULTS]
    lines.append(f"- {'❌' if errors else '✅'} No JavaScript errors on the page")
    with open(path, "a") as f:
        f.write("\n".join(lines) + "\n")


# Instead of sleeping a fixed time after each tap, wait until the app has settled: a short beat for the render, then
# until no save is waiting or in flight (this also covers the ~700 ms typing debounce). The old fixed wait is the cap.
IDLE_JS = "() => typeof pending === 'undefined' || Object.values(pending).every(p => !p.dirty && !p.inflight)"
async def idle(page, ms):
    await page.wait_for_timeout(min(ms, 25))
    try:
        await page.wait_for_function(IDLE_JS, timeout=max(ms, 1500), polling=25)
    except Exception:
        pass

# For animations (smooth scroll, sheet slide) and photo shrinking: wait until the condition the next check tests is true, capped at the old wait.
async def until(page, js, ms):
    try:
        await page.wait_for_function("() => " + js, timeout=ms, polling=25)
    except Exception:
        pass
async def new_page(browser, errors, seed=None, board=None):
    ctx = await browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")   # sync.py tests that part
    for key, rows in (("mockdocs", seed), ("mockboard", board)):
        if rows is not None:
            await ctx.add_init_script(f"if(!sessionStorage.getItem('{key}'))sessionStorage.setItem('{key}',{json.dumps(json.dumps(rows))})")
    page = await ctx.new_page(); page.set_default_timeout(10000)
    page.on("pageerror", lambda e: errors.append(str(getattr(e, "stack", "") or e)))
    page.on("console", lambda m: "Content Security Policy" in m.text and errors.append(m.text))
    return page


async def sign_in(page):
    await page.fill("#lem", "test@example.com"); await page.fill("#lpw", "pw12345678")
    await page.click("#lbtn"); await idle(page, 700)


async def settings(page):
    return await page.evaluate("window.__docs['settings/main']||{}")


async def new_person(browser, errors):
    """A new person: sign-in, intake, first food, workout and program edits."""
    page = await new_page(browser, errors)
    await page.goto(URL); await idle(page, 400)
    check(await page.evaluate("document.body.classList.contains('signedout')"), "Opens on the sign-in screen")

    await page.fill("#lem", "test@example.com"); await page.fill("#lpw", "wrong")
    await page.click("#lbtn"); await idle(page, 200)
    check("Wrong email or password" in await page.inner_text("#aerr"), "Wrong password shows an error")

    await page.fill("#lpw", "pw12345678"); await page.click("#lbtn"); await idle(page, 700)
    check(not await page.evaluate("document.body.classList.contains('signedout')"), "Correct password signs in")
    check("Saved" in await page.inner_text("#status"), "Data finishes loading")

    check("set up your plan" in (await page.inner_text("#app")).lower()
          and not await page.is_visible("#nav"), "New person sees the intake form, without the tabs")
    await page.click("#me"); await idle(page, 150)
    check("Sign out" in await page.inner_text("#app"), "Account menu opens during setup (so you can sign out)")
    await page.click("button[data-act=meback]"); await idle(page, 150)
    await page.click("button[data-act=intake]"); await idle(page, 150)
    check("Fill in" in await page.inner_text("#in_err"), "Intake asks for missing answers")

    await page.select_option("#in_sex", "m"); await page.fill("#in_age", "23")
    await page.fill("#in_ft", "5"); await page.fill("#in_inch", "10"); await page.fill("#in_wt", "170")
    await page.select_option("#in_goal", "cut"); await page.select_option("#in_act", "low")
    await page.select_option("#in_days", "4"); await page.select_option("#in_exp", "new")
    await page.fill("#in_routine", "Mon: bench 3x8 at 185, rows 3x10"); await page.fill("#in_focus", "Bigger chest")
    await page.click("button[data-act=intake]"); await idle(page, 300)
    reqs = await page.evaluate("window.__reqs")
    check(len(reqs) == 1 and reqs[0]["answers"]["routine"].startswith("Mon: bench") and reqs[0]["answers"]["goal"]
          and not (await settings(page)).get("intakePending"), "Intake answers are sent as a request")
    s = await settings(page)
    prog = s.get("program", {})
    check(len(prog.get("order", [])) == 4 and prog["sched"][1] == "upA"
          and all(e["s"] <= 3 for d in prog["days"].values() for e in d["ex"]),
          "Intake builds a 4-day program (3 sets max for a newer lifter)")
    # 170 lb, 5'10", 23, male, desk: BMR ≈ 1775, ×1.4 ≈ 2485, −400 → 2100. Protein 1 g/lb on a cut → 170.
    check(s.get("cal") == 2100 and s.get("pro") == 170 and s.get("goal") == 160 and not s.get("legacy"),
          "Intake sets calorie, protein and goal-weight targets")
    check(s.get("focus") == ["chest", "uchest"], "The 'what do you want to improve' answer sets the focus muscles")
    check(await page.evaluate("JSON.stringify([focusFrom('Upper chest and side delts'), focusFrom('bigger arms, wider back'), focusFrom('lose my gut')])")
          == '[["uchest","sdelt"],["sdelt","biceps","triceps","lats","uback"],[]]', "Focus words map to the right muscles")
    check(await page.is_visible("#nav") and "Your plan is ready" in await page.inner_text("#app"),
          "Tabs come back after the intake")
    first = (await page.inner_text("#firststeps")).lower()
    check("getting set up" in first and "0 of 4 done" in first and "log a workout" in first and await page.locator("#firststeps .eyebrow").count() == 1,
          "A new person gets a short checklist in the coach style")

    await page.click("button[data-act=quick]")
    await page.click("button[data-act=foods]"); await idle(page, 400)
    check("snap or describe" not in (await page.inner_text(".sheet")).lower(), "Photo estimates stay hidden until they're set up")
    check(await page.locator("#camfile").count() == 0, "The camera button stays hidden until they're set up")
    await page.click("button[data-act=sheetx]"); await idle(page, 200)
    await page.fill("input[data-day=weight]", "170.2"); await idle(page, 1500)
    docs = await page.evaluate("JSON.stringify(window.__docs)")
    check("170.2" in docs and '"food":[{' in docs, "Quick-add food and weight save")

    await page.click("nav button[data-tab=plan]"); await idle(page, 200)
    check("Mom" not in await page.inner_text("#app") and "Pozole" not in await page.inner_text("#app"),
          "Plan tab has none of Pablo's personal notes")
    await page.click("tr.tdy select", timeout=3000)
    check(True, "Today's row in the weekly split can be tapped")
    await page.click("details.pday summary")
    await page.fill("input[data-pd=upA][data-pe='0'][data-pf=n]", "DB bench press")
    await page.select_option("select[data-sched='3']", "loB"); await idle(page, 1000)
    s = await settings(page)
    check(s["program"]["days"]["upA"]["ex"][0]["n"] == "DB bench press" and s["program"]["sched"][3] == "loB",
          "Program editor saves an exercise rename and a split change")
    await page.click("button[data-act=pexadd][data-k=upA]"); await idle(page, 200)
    s = await settings(page)
    check(s["program"]["days"]["upA"]["ex"][-1]["n"] == "New exercise", "Program editor adds an exercise")

    await page.click("nav button[data-tab=workout]"); await idle(page, 200)
    await page.select_option("#wprog", "upA"); await idle(page, 200)
    check("db bench press" in (await page.inner_text("#app")).lower(), "Workout uses the edited program")
    await page.evaluate("""() => { const w = curWorkout(); w.ex[0].ss = 'A'; w.ex[1].ss = 'A'; putWorkout(w); render(); }""")
    await idle(page, 200)
    check(await page.locator(".tag[data-act=sstoggle]").count() >= 2 and await page.locator(".tag.off").count() == 0, "Superset badges show on both exercises")
    open_before = await page.evaluate("S.exOpen")
    await page.click(".tag[data-act=sstoggle] >> nth=0"); await idle(page, 300)
    check(await page.locator(".tag.off").count() >= 2 and await page.evaluate("curWorkout().ssOff.join()") == "A"
          and await page.evaluate("nextOpen(curWorkout(), 0)") == 0, "Tapping the badge turns the superset off for the day")
    check(await page.evaluate("S.exOpen") == open_before, "Tapping the badge did not open the exercise")
    await page.click(".tag[data-act=sstoggle] >> nth=0"); await idle(page, 300)
    check(await page.locator(".tag.off").count() == 0 and await page.evaluate("nextOpen(curWorkout(), 0)") == 1, "Tapping it again turns the superset back on")
    await page.evaluate("const w = curWorkout(); w.ex[0].rest = 45; putWorkout(w)")
    check(await page.evaluate("restOf(curWorkout(), curWorkout().ex[0])") == 45, "Inside a superset the short rest stays")
    await page.click(".tag[data-act=sstoggle] >> nth=0"); await idle(page, 300)
    check(await page.evaluate("restOf(curWorkout(), curWorkout().ex[0])") == 120, "With the superset off, the exercise rests at least 2:00")
    await page.click(".tag[data-act=sstoggle] >> nth=0"); await idle(page, 300)
    await page.evaluate("S.wp = null; render()"); await idle(page, 200)
    check(await page.input_value("#wprog") == "upA", "The session picked for the day is still there when you come back")
    await page.evaluate("S.wd = '2000-01-05'; S.wp = wpFor(S.wd); render()"); await idle(page, 200)
    check(await page.input_value("#wprog") != "upA" or await page.evaluate("schedOn('2000-01-05')") == "upA",
          "Another day is not affected by the pick")
    await page.evaluate("S.wd = today(); S.wp = wpFor(S.wd); render()"); await idle(page, 200)

    await page.click("nav button[data-tab=plan]"); await idle(page, 200)
    check("Copy all data" not in await page.inner_text("#app") and "Sign out" not in await page.inner_text("#app"),
          "Account and backup are no longer in Plan")
    await page.click("#me"); await idle(page, 200)
    app = await page.inner_text("#app")
    check((await page.inner_text("#me")).upper() == "P" and "Sign out" in app and "Copy all data" in app,
          "Header button opens Account & data (account, backup)")
    check((await page.inner_text("#htitle")).lower() == "pablo!" and await page.is_visible("#hhi") and (await page.inner_text("#hhi")).rstrip(",") in ("Hi", "Good day", "Howdy", "Greetings", "Salutations", "Wassup wit it", "Get working", "You got this"),
          "The header greets you with one of the greetings and your name")
    await page.evaluate("S.push = {on: true, endpoint: 'https://push.example.com/abcdefghij', morning: 8, evening: 18, notify_weigh: true, notify_train: true, notify_rest: true}; render()")
    await page.click("button[data-act=pushtest]"); await idle(page, 300)
    check("sent. if nothing" in (await page.inner_text("#app")).lower(), "Send a test notification reports the result")
    await page.uncheck("input[data-pushn=notify_rest]"); await idle(page, 200)
    check(await page.evaluate("S.push.notify_rest === false") and await page.is_checked("input[data-pushn=notify_weigh]"),
          "Each notification has its own switch")
    await page.evaluate("S.push = {on: false}; S.pushNote = ''; render()")
    await idle(page, 200)
    # Reminders that were on and got dropped by the phone are set up again when the app opens, only if they were on here before.
    fake = """() => {
      Object.defineProperty(Notification, 'permission', {get: () => 'granted', configurable: true});
      window.__subbed = 0;
      const sub = {toJSON: () => ({endpoint: 'https://push.example.com/fresh', keys: {p256dh: 'a', auth: 'b'}})};
      Object.defineProperty(navigator, 'serviceWorker', {configurable: true, value: {ready: Promise.resolve({pushManager: {
        getSubscription: async () => null, subscribe: async () => { window.__subbed++; return sub; }}})}});
      window.__calls.length = 0; }"""
    await page.evaluate(fake)
    await page.evaluate("LS.del(lsKey('pushwant')); pushHeal()"); await idle(page, 300)
    check(await page.evaluate("window.__subbed") == 0, "Reminders that were never turned on here are not set up behind your back")
    await page.evaluate("LS.set(lsKey('pushwant'), {morning: 7, evening: 19, notify_weigh: true, notify_train: false, notify_rest: true}); pushHeal()")
    await idle(page, 400)
    check(await page.evaluate("window.__subbed") == 1 and await page.evaluate("window.__calls.some(c => c[0] === 'push_subs')")
          and await page.evaluate("S.push.on && S.push.morning === 7 && S.push.notify_train === false"),
          "Dropped reminders are set up again with the same settings")
    await page.evaluate("pushOff()"); await idle(page, 300)
    check(await page.evaluate("LS.get(lsKey('pushwant'))") is None, "Turning reminders off forgets them, so they stay off")
    app = await page.inner_text("#app")
    check("intake requests" in app.lower() and "pablo" in app and "· New" in app, "Admin sees the intake request")
    prompt = await page.evaluate("reqPrompt(window.__reqs[0], 'pablo')")
    check("Mon: bench 3x8 at 185" in prompt and "Bigger chest" in prompt and "Planet Fitness" in prompt
          and '"sched"' in prompt, "Copy for Claude includes the answers, the rules and the format")
    await page.click("button[data-act=reqcopy]"); await idle(page, 300)
    app = await page.inner_text("#app")
    check("Copied ✓" in app or "Couldn’t copy automatically" in app, "Copy for Claude copies, or shows the text to copy")
    await page.click("button[data-act=reqopen]"); await page.fill("#reqplan", "here you go: not a program")
    await page.click("button[data-act=reqsend]"); await idle(page, 200)
    check("has a problem" in await page.inner_text("#app") and (await page.evaluate("window.__reqs"))[0]["status"] == "new",
          "A bad program is rejected with a message")
    plan = {"program": {"days": {"a": {"t": "Chest day", "ex": [{"n": "Incline Smith press", "s": 4, "r": "6-10", "rest": 150}]},
                                 "b": {"t": "Leg day", "ex": [{"n": "Hack squat", "s": 3, "r": "8-12", "rest": 180}]}},
                        "order": ["a", "b"], "sched": ["rest", "a", "b", "rest", "a", "b", "rest"]},
            "presets": [{"g": "Meals", "n": "Chipotle bowl", "c": 650, "p": 45}], "cal": 2300, "focus": ["lats", "nope"]}
    await page.fill("#reqplan", "Here it is:\n```json\n" + json.dumps(plan) + "\n```")
    await page.click("button[data-act=reqsend]"); await idle(page, 300)
    reqs = await page.evaluate("window.__reqs")
    check(reqs[0]["status"] == "sent" and reqs[0]["plan"]["program"]["order"] == ["a", "b"] and "Sent ✓" in await page.inner_text("#app"),
          "Admin sends a program back (pasted with extra text around it)")

    await page.reload(); await idle(page, 800)
    check(not await page.evaluate("document.body.classList.contains('signedout')"), "Stays signed in after reload")
    check("set up your plan" not in (await page.inner_text("#app")).lower(), "No intake again after reload")
    await page.click("nav button[data-tab=today]"); await idle(page, 300)
    check("new program is ready" in (await page.inner_text("#app")).lower(), "The person sees their new program waiting")
    await page.click("button[data-act=planuse]"); await idle(page, 400)
    s = await settings(page)
    check(s["program"]["order"] == ["a", "b"] and s["cal"] == 2300 and any(x["n"] == "Chipotle bowl" for x in s["presets"])
          and (await page.evaluate("window.__reqs"))[0]["status"] == "applied"
          and "new program is ready" not in (await page.inner_text("#app")).lower(),
          "Use it switches the program, targets and foods, and marks it applied")
    check(s.get("focus") == ["lats"], "A written program can set the focus muscles, and unknown ones are dropped")

    await page.click("#me"); await idle(page, 150)
    await page.click("#me"); await idle(page, 150)
    check("Account" not in await page.inner_text("#app"), "Tapping the header button again goes back")
    for tab in ["today", "workout", "progress", "plan"]:
        await page.click(f"nav button[data-tab={tab}]"); await idle(page, 150)
    check(True, "All four tabs open")
    # A new person sees only what has something in it.
    await page.click("nav button[data-tab=progress]"); await idle(page, 200)
    body = (await page.inner_text("#app")).lower()
    check("bodyweight" in body and "waist" not in body and "measurements" not in body and "progress photos" in body
          and await page.locator("#app .seg").count() == 1, "Progress leaves out Waist and Measurements until they have data, and Photos is one line")
    await page.click(".ibtn[data-id=bw]"); await idle(page, 150)
    check("dots are daily weigh-ins" not in body and "dots are daily weigh-ins" in (await page.inner_text("#app")).lower(),
          "Explanations stay behind the (i) button until it's tapped")
    await page.click("button[data-act=psec][data-v=friends]"); await idle(page, 700)
    friends = (await page.inner_text("#app")).lower()
    check("only one here so far" in friends and "head to head" not in friends and await page.locator("table.board").count() == 0,
          "Friends is one line until someone else has logged")
    await page.click("nav button[data-tab=today]"); await idle(page, 200)
    left = (await page.inner_text("#firststeps")).lower()
    await page.click("button[data-act=welcomed]"); await idle(page, 300)
    check("of 4 done" in left and "0 of 4" not in left and await page.locator("#firststeps").count() == 0 and (await settings(page)).get("welcomed") is True,
          "The checklist tracks what's done and can be hidden")
    await page.context.close()


async def older_account(browser, errors):
    """Pablo, from before per-person programs."""
    seed = {"settings/main": {"cal": 2600, "pro": 160, "swaps": {"push:4": "Cable lateral raise"},
                              "presets": [{"g": "Work orders", "n": "Jersey Mike's #43", "c": 1010, "p": 45}]},
            "days/2026-11-08": {"date": "2026-11-08", "food": [], "steps": 6539}}
    page = await new_page(browser, errors, seed)
    await page.goto(URL); await idle(page, 300); await sign_in(page)
    s = await settings(page)
    prog = s.get("program", {})
    check("set up your plan" not in (await page.inner_text("#app")).lower() and s.get("legacy")
          and prog.get("sched", [None])[0] == "push" and s.get("cal") == 2600,
          "Existing data moves into a saved program, with no intake")
    check(s.get("focus") == ["uchest", "chest", "sdelt", "rdelt", "biceps", "triceps"],
          "Pablo's focus muscles come from his stated goal: chest, shoulders and arms")
    check(prog["days"]["push"]["ex"][4]["n"] == "Cable lateral raise" and not s.get("swaps"),
          "Saved 'Always' swaps carry over into the program")
    await page.click("nav button[data-tab=plan]"); await idle(page, 200)
    check("pozole" not in (await page.inner_text("#app")).lower(), "Plan keeps the rules and food tips folded away")
    await page.click("details.how summary"); await idle(page, 150)
    check("pozole" in (await page.inner_text("#app")).lower() and "double progression" in (await page.inner_text("#app")).lower(),
          "How this works opens the rules and Pablo's own food cheat sheet")
    await page.evaluate("window.__failInsert = true")
    await page.click("button[data-act=redo]"); await idle(page, 200)
    await page.select_option("#in_sex", "m"); await page.fill("#in_age", "23"); await page.fill("#in_ft", "5")
    await page.fill("#in_inch", "8"); await page.fill("#in_wt", "165"); await page.select_option("#in_goal", "bulk")
    await page.fill("#in_focus", "Upper chest and side delts")
    await page.click("button[data-act=intake]"); await idle(page, 300)
    check("intakePending" in await settings(page), "If sending fails, the answers are kept to send later")
    await page.evaluate("window.__failInsert = false")
    await page.click("#me"); await idle(page, 300)
    await page.click("button[data-act=reqresend]"); await idle(page, 300)
    reqs = await page.evaluate("window.__reqs")
    check(len(reqs) == 1 and reqs[0]["answers"]["focus"] == "Upper chest and side delts" and not (await settings(page)).get("intakePending"),
          "Send now delivers them from the account page")
    # Later, from Plan: send just the custom questions without rebuilding anything.
    await page.click("nav button[data-tab=plan]"); await idle(page, 300)
    prog_before = json.dumps((await settings(page))["program"], sort_keys=True); cal_before = (await settings(page)).get("cal")
    await page.click("button[data-act=ask]"); await idle(page, 200)
    check(await page.locator("#in_routine").count() == 1 and await page.locator("#in_sex").count() == 0,
          "Ask for a custom program shows only the custom questions")
    await page.click("button[data-act=asksend]"); await idle(page, 200)
    check("Fill in your current routine" in await page.inner_text("#in_err"), "Sending it empty asks for at least the routine or what to improve")
    await page.fill("#in_routine", "PPL, 5 days"); await page.fill("#in_injury", "Left shoulder clicks")
    await page.click("button[data-act=asksend]"); await idle(page, 400)
    reqs = await page.evaluate("window.__reqs"); st = await settings(page)
    a = reqs[0]["answers"] if reqs else {}
    check(len(reqs) == 2 and a.get("routine") == "PPL, 5 days" and a.get("injuries") == "Left shoulder clicks" and a.get("age") == 23
          and json.dumps(st["program"], sort_keys=True) == prog_before and st.get("cal") == cal_before and not st.get("intakePending")
          and "You’ll get a card here" in await page.inner_text("#app") and await page.locator("#in_routine").count() == 0,
          "Send delivers the answers with the person's basics, and the program and targets stay the same")
    await page.evaluate("window.__failInsert = true")
    await page.click("button[data-act=ask]"); await idle(page, 200)
    await page.fill("#in_focus", "Bigger arms"); await page.click("button[data-act=asksend]"); await idle(page, 400)
    check("Couldn’t send yet" in await page.inner_text("#app") and (await settings(page)).get("intakePending", {}).get("focus") == "Bigger arms",
          "If sending fails, it says so and keeps the answers for Send now")
    await page.evaluate("window.__failInsert = false")
    await page.context.close()


async def with_history(browser, errors):
    """Someone with a few weeks of history: every tab, coaching cards, the board, photos, offline."""
    today = datetime.date.today()
    ago = lambda n: (today - datetime.timedelta(days=n)).isoformat()
    sunday = ago((today.weekday() + 1) % 7)
    lift = lambda w, r: {"n": "Lat pulldown", "s": 3, "r": "8-12", "rest": 90, "ti": 0, "sets": [{"w": w, "r": r, "d": True}] * 3}
    seed = {"settings/main": {"cal": 2400, "pro": 150, "goal": 170, "program": {
                "days": {"a": {"t": "Back day", "ex": [{"n": "Lat pulldown", "s": 3, "r": "8-12", "rest": 90,
                                                        "note": "Once you hit 10 on all 3 sets, go up a plate."},
                                                       {"n": "Cable curl", "s": 3, "r": "10-12", "rest": 60}]}},
                "order": ["a"], "sched": ["a"] * 7}},
            f"days/{ago(1)}": {"date": ago(1), "food": [{"n": "Burrito", "c": 700, "p": 40, "q": 1}], "steps": 9000}}
    for n, reps in ((35, 10), (28, 8), (21, 8), (7, 8)):  # best 5 weeks ago, then three sessions without beating it
        seed[f"workouts/{ago(n)}_a"] = {"date": ago(n), "prog": "a", "title": "Back day", "done": True, "ex": [lift(120, reps)]}
    seed[f"workouts/{ago(7)}_a"]["ex"].append({"n": "Cable curl", "s": 3, "r": "10-12", "rest": 60, "ti": 1,
                                               "sets": [{"w": 40, "r": r, "d": True} for r in (10, 10, 9)]})
    for n in (2, 3, 4):
        seed[f"days/{ago(n)}"] = {"date": ago(n), "food": [], "weight": 171}
    seed[f"days/{ago(2)}"].update({"chest": 40, "arm": 14.25, "waist": 32})
    seed[f"days/{ago(20)}"] = {"date": ago(20), "food": [], "chest": 39.5, "arm": 14, "waist": 32}
    buddy = [{"user_id": "u2", "week": sunday, "name": "sam", "workouts": 3, "protein_days": 2, "steps": 7000, "strength": 6.5,
              "planned": 3, "last_workout": ago(0), "last_title": "Push"},
             {"user_id": "u2", "week": ago((today.weekday() + 1) % 7 + 7), "name": "sam", "workouts": 3, "protein_days": 5, "steps": 8000,
              "strength": 2.0, "planned": 3, "last_workout": ago(8), "last_title": "Legs"}]
    page = await new_page(browser, errors, seed, buddy)
    await page.goto(URL); await idle(page, 300); await sign_in(page)
    app = (await page.inner_text("#app")).lower()
    check(await page.locator("#hero .ring").count() == 3 and await page.locator(".wkstrip .wd").count() == 7
          and "workouts this week" in app, "Today shows the day's three numbers and the week strip")
    check("week check-in" in app and "1 of 7 workouts" in app and "stalled: lat pulldown" in app,
          "Today opens with last week's check-in")
    await page.click("nav button[data-tab=plan]"); await idle(page, 1200)
    check("go up 15 lbs" in (await settings(page))["program"]["days"]["a"]["ex"][0]["note"],
          "An old saved note is reworded once in the saved program")
    await page.click("nav button[data-tab=today]"); await idle(page, 300)
    await page.click("button[data-act=checkok]"); await idle(page, 300)
    check("week check-in" not in (await page.inner_text("#app")).lower() and (await settings(page)).get("checkin") == sunday,
          "Got it puts the check-in away until next week")
    check("same as yesterday" in app and "try " in app and " g for " in app and "burrito" in (await page.inner_text(".chips")).lower()
          and await page.locator(".chips button").count() == 6,
          "Today fits the essentials: six most-used foods, yesterday's log and a protein idea")
    body = [await page.is_visible(f"input[data-day={f}]") for f in ("weight", "steps", "sleep", "cardio", "chest", "shoulders", "arm", "waist")]
    check(all(body) and await page.get_attribute("input[data-day=waist]", "placeholder") == "32" and await page.locator("button[data-act=bodymore]").count() == 0,
          "Cardio, sleep and measurements are always there under Body, with the last numbers in gray")
    await page.click("button[data-act=quick]"); await idle(page, 300)
    food = await page.evaluate(f"(window.__docs['days/{ago(0)}']||{{}}).food||[]")
    check(len(food) == 1 and food[0]["n"] == "Burrito" and "700" in await page.inner_text("#hero"),
          "Tapping a recent food logs it and updates the numbers")
    names = await page.evaluate("""(()=>{const keep=S.settings.presets;
        S.settings.presets=[{n:'Oats',c:150,p:5},{n:'Bar',c:150,p:20},{n:'Burrito',c:700,p:40}];
        const a=topFoods(S.dk).map(f=>f.n);
        S.settings.presets=[{n:'Oats',c:150,p:5},{n:'Bar',c:150,p:20}];const b=topFoods(S.dk).map(f=>f.n);
        S.settings.presets=keep;return [a,b]})()""")
    sets = await page.evaluate("""(()=>{const keep=S.settings.program;
        S.settings.program={days:{pull:{t:'Pull',ex:[{n:'Single-arm seated row',s:3,r:'10-12',rest:90}]},
          upper:{t:'Upper',ex:[{n:'Seated cable row',s:3,r:'10-12',rest:90},{n:'Single-arm seated row',s:2,r:'10-12',rest:90,note:'Optional'}]}},
          order:['pull','upper'],sched:['pull','upper','rest','rest','rest','rest','rest']};
        const r=[progEx('Single-arm seated row','upper').s,progEx('Seated cable row','pull').s];S.settings.program=keep;return r})()""")
    check(sets == [3, 3], "A swap to a lift that's in the program twice takes the version with the most sets")
    trade = await page.evaluate("""(()=>{const keep=clone(S.settings),sun=weekStart(addDays(today(),14)),tue=addDays(sun,2);
        S.settings=Object.assign(clone(keep),{program:{days:{a:{t:'Chest + back',ex:[{n:'Seated cable row',s:3,r:'10-12',rest:90},{n:'Pec deck',s:3,r:'12-15',rest:60,ss:'A'},{n:'Reverse pec deck',s:3,r:'10-15',rest:60,ss:'A'}]},
          b:{t:'Pull',ex:[{n:'Single-arm seated row',s:4,r:'8-10',rest:120,note:'Per arm.',ss:'B'},{n:'Lat pulldown',s:3,r:'8-12',rest:120,ss:'B'}]}},
          order:['a','b'],sched:['a','rest','b','rest','rest','rest','rest']}});
        const w=getWorkout(sun,'a'),m1=swapTo(w,0,'Single-arm seated row',false),e=clone(w.ex[0]),t1=getWorkout(tue,'b').ex.map(x=>x.n+':'+x.s),tb=getWorkout(tue,'b').ssOff;
        const m2=swapTo(w,0,'Lat pulldown',false),t2=getWorkout(tue,'b').ex.map(x=>x.n+':'+x.s);
        const m3=swapTo(w,0,'Machine row',false),t3=getWorkout(tue,'b').ex.map(x=>x.n),s3=w.ex[0].s;
        const w2=getWorkout(sun,'a'),m4=swapTo(w2,0,'Single-arm seated row',true),P=S.settings.program,p4=[P.days.a.ex[0].n+':'+P.days.a.ex[0].s,P.days.b.ex[0].n+':'+P.days.b.ex[0].s];
        const w3=getWorkout(sun,'a');swapTo(w3,1,'Dips',false);const o1=w3.ssOff;swapTo(w3,1,'Pec deck',false);const o2=w3.ssOff;
        swapTo(w3,1,'Dips',true);const A=S.settings.program.days.a.ex,p5=A.map(x=>x.n+':'+(x.ss||'-')+':'+x.rest);
        S.settings=Object.assign(clone(keep),{program:{days:{a:{t:'Back',ex:[{n:'Seated cable row',s:3,r:'10-12',rest:90},{n:'Lat pulldown',s:3,r:'8-12',rest:120},
          {n:'Single-arm seated row',s:2,r:'10-12',rest:90,note:'Optional'}]}},order:['a'],sched:['a','rest','rest','rest','rest','rest','rest']}});
        const w4=getWorkout(sun,'a'),m6=swapTo(w4,0,'Single-arm seated row',false),d6=w4.ex.map(x=>x.n+':'+x.sets.length);
        putSettings(keep);return {m1,e:[e.n,e.s,e.r,e.note],t1,m2,t2,m3,t3,s3,m4,p4,tb,o1,o2,p5,m6,d6}})()""")
    check(trade["m1"] == "Seated cable row moved to Tuesday's Pull" and trade["e"] == ["Single-arm seated row", 4, "8-10", "Per arm."]
          and trade["t1"] == ["Seated cable row:3", "Lat pulldown:3"],
          "Swapping today for a lift from a later day this week trades them: each keeps its own sets, and the other day gets the swapped-out lift")
    check(trade["t2"] == ["Single-arm seated row:4", "Seated cable row:3"] and trade["m3"] == "" and trade["t3"] == ["Single-arm seated row", "Lat pulldown"] and trade["s3"] == 3,
          "Swapping the same slot again replaces the earlier trade; a lift that isn't in the program keeps the slot's sets and trades nothing")
    check(trade["tb"] == ["B"] and trade["o1"] == ["A"] and trade.get("o2") is None
          and trade["p5"] == ["Single-arm seated row:-:120", "Dips:-:90", "Reverse pec deck:-:90"],
          "A swap breaks the superset it was paired in (off for today, removed from the program on Always); swapping back turns it on")
    names6 = [x.split(":")[0] for x in trade["d6"]]
    check(names6[0] == "Single-arm seated row" and len(set(names6)) == 3 and names6[1] == "Lat pulldown" and names6[2] not in ("Seated cable row", "Single-arm seated row")
          and trade["d6"][2].endswith(":2") and "already later today, so that one is now " + names6[2] in trade["m6"],
          "Swapping in a lift that's already later today turns that copy into another lift for the same muscle, so nothing repeats and no slot is lost")
    check(trade["m4"] == "Seated cable row moved to Pull" and trade["p4"] == ["Single-arm seated row:4", "Seated cable row:3"],
          "Always trades the two lifts in the program")
    check(names[0][:3] == ["Burrito", "Oats", "Bar"] and names[1][:3] == ["Oats", "Bar", "Burrito"],
          "Saved quick-add foods come first on Today (the ones you log most lead), then foods you log often")
    check("sam finished push today" in (await page.inner_text("#app")).lower(), "Today shows that your friend trained")

    await page.evaluate("sessionStorage.setItem('mockest','1')")
    await page.click("button[data-act=foods]"); await idle(page, 400)
    check("snap or describe" in (await page.inner_text(".sheet")).lower(), "Photo estimates appear once the server function says it's ready")
    await page.fill("#snaptxt", "3 tacos"); await page.click("button[data-act=snap]"); await idle(page, 400)
    sent = await page.evaluate("window.__lastEstimate")
    check(await page.input_value("input[data-sn='0'][data-sf=n]") == "Test taco" and sent["note"] == "3 tacos" and "who" in sent and "prompt" not in sent,
          "An estimate comes back for review; the app sends only the note and who is eating")
    # Gallery: pick several photos at once (the plate and its label); they go in one estimate.
    px = __import__("base64").b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
    check(await page.get_attribute("#snapfile", "multiple") is not None, "The gallery picker lets you choose several photos")
    await page.set_input_files("#snapfile", [{"name": n, "mimeType": "image/png", "buffer": px} for n in ("plate.png", "label.png")]); await idle(page, 300)
    check(await page.locator(".snapwrap").count() == 2 and "add another" in (await page.inner_text(".sheet")).lower(), "Both photos show, with Add another")
    await page.set_input_files("#snapfile", [{"name": n, "mimeType": "image/png", "buffer": px} for n in ("label.png", "receipt.png", "extra.png")]); await idle(page, 300)
    check(await page.locator(".snapwrap").count() == 3 and await page.locator("#snapfile").count() == 0, "A photo already added isn't added twice, it stops at 3, and Add hides")
    await page.click("button[data-act=snapdrop][data-i='2']"); await idle(page, 200)
    check(await page.locator(".snapwrap").count() == 2, "✕ removes one photo")
    await page.evaluate("window.__lastEstimate = null")
    await page.click("button[data-act=snap]"); await until(page, "!!window.__lastEstimate", 3000); await idle(page, 200)
    sent = await page.evaluate("window.__lastEstimate")
    check(sent and len(sent.get("images") or []) == 2 and sent.get("image") == sent["images"][0] and sent["note"] == "3 tacos",
          "Estimate sends every photo in one request (and the first as before, for older servers)")
    await page.click("button[data-act=snapadd]"); await idle(page, 300)
    check(any(f["n"] == "Test taco" and f["q"] == 3 for f in (await page.evaluate(f"window.__docs['days/{ago(0)}']"))["food"]),
          "Adding the estimate logs it")
    check(await page.evaluate("(S.snaps||[]).length") == 0, "Adding clears the photos")
    check(await page.locator(".sheet").count() == 0, "Adding an estimate closes the Add foods sheet")
    # The camera button on the Food card: photo only, confirm, send, review, add.
    check(await page.locator("#camfile").count() == 1 and "add foods" in (await page.inner_text("#app")).lower(),
          "The Food card shows a camera button and Add foods once estimates are ready")
    cam_png = __import__("base64").b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
    await page.evaluate("window.__lastEstimate = null")
    await page.set_input_files("#camfile", {"name": "plate.png", "mimeType": "image/png", "buffer": cam_png}); await until(page, "!!document.querySelector('.campic')", 3000)
    check(await page.is_visible(".campic") and await page.is_visible("button[data-act=snap]") and not await page.evaluate("window.__lastEstimate"),
          "Taking a photo shows it with Send and Retake, and nothing is sent yet")
    await page.fill("#camnote", "double chicken"); await page.click("button[data-act=snap]"); await until(page, "!!window.__lastEstimate && !!document.querySelector(\"input[data-sn='0'][data-sf=n]\")", 3000)
    sent = await page.evaluate("window.__lastEstimate")
    check(sent and sent["note"] == "double chicken" and sent.get("image") and len(sent.get("images") or []) == 1 and await page.is_visible("input[data-sn='0'][data-sf=n]") and not await page.is_visible("#snapsave"),
          "Send sends the photo and the optional one-line note, then the estimate comes back for review")
    check(await page.evaluate("(()=>{const s=document.querySelector('.sheet');return s.scrollWidth<=s.clientWidth})()"), "The estimate review fits the screen without scrolling sideways")
    check(await page.evaluate("JSON.stringify([shortNote('Counted the base bowl plus chicken.'), shortNote('word '.repeat(200)).endsWith('word…'), shortNote('word '.repeat(200)).length<=601])")
          == '["Counted the base bowl plus chicken.",true,true]', "The estimate note shows in full; a very long one ends on a whole word")
    await page.click("button[data-act=snapadd]"); await idle(page, 300)
    check(not await page.is_visible(".sheet") and not await page.is_visible(".campic"), "Adding closes the camera sheet")
    await page.click("button[data-act=foods]"); await idle(page, 300)
    sheet = (await page.inner_text(".sheet")).lower()
    check("add foods" in sheet and "recent" in sheet and "greek yogurt" in sheet, "Add foods opens the full list as a sheet")
    await page.fill("#fsearch", "greek"); await idle(page, 150)
    check(await page.locator(".sheet .chips button:visible").count() == 1, "Search narrows the list")
    await page.fill("#cn", "Test bar"); await page.fill("#cc", "200"); await page.fill("#cp", "20")
    await page.click("button[data-act=custom]"); await idle(page, 200)
    check(await page.locator(".sheet").count() == 0 and "test bar" in (await page.inner_text("#flog")).lower(), "A custom Add logs the food and closes the sheet")
    await page.click("button[data-act=foods]"); await idle(page, 300)
    await page.click("button[data-act=qedit]"); await idle(page, 200)
    await page.fill("input[data-pre='0'][data-pf=c]", "222"); await idle(page, 1000)
    check((await settings(page))["presets"][0]["c"] == 222, "Edit in the sheet changes a quick-add food's numbers")
    await page.click("button[data-act=sheetx]"); await idle(page, 200)
    check(await page.locator(".sheet").count() == 0, "Done closes the sheet")
    swipe = """([sel, dy]) => { const el = document.querySelector(sel); const mk = (type, y) => new TouchEvent(type, {bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [new Touch({identifier: 1, target: el, clientX: 100, clientY: y})]});
      el.dispatchEvent(mk('touchstart', 100)); el.dispatchEvent(mk('touchmove', 100 + dy / 2)); el.dispatchEvent(mk('touchmove', 100 + dy)); el.dispatchEvent(mk('touchend', 100 + dy)); }"""
    await page.click("button[data-act=foods]"); await idle(page, 300)
    await page.evaluate(swipe, [".sheethead h2", 40]); await idle(page, 400)
    check(await page.locator(".sheet").count() == 1, "A short swipe down leaves the sheet open")
    await page.evaluate(swipe, [".sheethead h2", 260]); await until(page, "!document.querySelector('.sheet')", 500)
    check(await page.locator(".sheet").count() == 0, "Swiping the sheet down closes it")
    await page.click("#flog li:has-text('Test bar') button[data-v='-1']"); await idle(page, 200)
    check("test bar" not in (await page.inner_text("#flog")).lower() and "Removed Test bar" in await page.inner_text("#toast"),
          "Removing a food offers Undo")
    await page.click("#undo"); await idle(page, 300)
    check("test bar" in (await page.inner_text("#flog")).lower(), "Undo puts it back")
    # Tap a logged food to fix its numbers or have half of it.
    await page.click("#flog li:has-text('Test bar') button[data-act=fedit]"); await idle(page, 200)
    check(await page.locator("#fe_c").input_value() == "200" and await page.locator("#fe_q").input_value() == "1", "Tapping a logged food opens it to edit, with its numbers filled in")
    await page.fill("#fe_n", "Test bar (half)"); await page.fill("#fe_c", "180"); await page.fill("#fe_q", "0.5")
    await page.click("button[data-act=fesave]"); await idle(page, 300)
    tb = await page.evaluate("JSON.stringify((S.days[today()].food||[]).find(f=>f.n==='Test bar (half)')||null)")
    log = await page.inner_text("#flog")
    check('"c":180' in tb and '"q":0.5' in tb and "×0.5" in log and "90 cal · 10 g" in log and "Updated Test bar (half)" in await page.inner_text("#toast"),
          "Saving an edit changes the name, calories and amount (halves work), and the totals follow")
    await page.click("#undo"); await idle(page, 300)
    check("Test bar (half)" not in await page.inner_text("#flog") and "Test bar" in await page.inner_text("#flog"), "Undo puts the food back as it was")
    await page.click("#flog li:has-text('Test bar') button[data-act=fedit]"); await idle(page, 200)
    await page.click("button[data-act=fex]"); await idle(page, 200)
    check(await page.locator("#fe_n").count() == 0, "Cancel closes the editor without changing anything")
    mg = await page.evaluate("""(()=>{const k=today(),keep=clone(S.days[k]);const d=clone(keep);d.food=[{n:'Egg',c:70,p:6,q:2},{n:'Eggs',c:70,p:6,q:1}];putDay(k,d);
      S.fedit={k,i:1};S.dk=k;render();$('#fe_n').value='Egg';saveFoodEdit(k,1);const a=JSON.stringify(S.days[k].food);
      S.fedit={k,i:0};render();$('#fe_q').value='0';saveFoodEdit(k,0);const b=S.days[k].food.length;putDay(k,keep);render();return [a,b]})()""")
    check(mg[0] == '[{"n":"Egg","c":70,"p":6,"q":3}]' and mg[1] == 0, "An edit that matches another logged food merges them, and 0 removes it")
    # A long log shows the 3 most recent foods, with Show all for the rest.
    keepd = await page.evaluate("JSON.stringify(S.days[today()]||{})")
    await page.evaluate("(()=>{const d=clone(S.days[today()]||{date:today()});d.food=Array.from({length:8},(_,i)=>({n:'Food '+i,c:100,p:10,q:1}));putDay(today(),d);S.logOpen=null;render()})()"); await idle(page, 300)
    shown = await page.locator("#flog li").count(); last = await page.inner_text("#flog li >> nth=-1")
    await page.click("button[data-act=logall]"); await idle(page, 150)
    full = await page.locator("#flog li").count()
    await page.click("#flog li:has-text('Food 0') button[data-v='1']"); await idle(page, 200)
    q0 = await page.evaluate("S.days[today()].food[0].q")
    await page.click("button[data-act=logall]"); await idle(page, 150)
    check(shown == 3 and "Food 7" in last and "logged · 8" in (await page.inner_text("#flog")).lower() and full == 8 and q0 == 2
          and await page.locator("#flog li").count() == 3, "A long food log shows the 3 most recent, Show all opens the rest, and their buttons work")
    await page.evaluate(f"(()=>{{putDay(today(),JSON.parse({json.dumps(keepd)}));render()}})()"); await idle(page, 300)

    await page.click("button[data-act=startw]"); await idle(page, 300)
    app = await page.inner_text("#app")
    check(await page.locator("button.exrow").count() == 2 and await page.locator(".exopen").count() == 0
          and await page.locator("button[data-act=wstart]").count() == 1, "Before you start, every exercise is folded and Start workout shows")
    await page.click("button[data-act=wstart]"); await idle(page, 500)
    app = await page.inner_text("#app")
    check("no progress since" in app.lower() and "10% lighter" in app and "110 × 12, 12, 12" in app, "A stalled lift gets a back-off suggestion and a lighter target")
    check("40 × 11, 10, 9" in app and await page.locator("button.exrow").count() == 1 and await page.locator(".exopen").count() == 1
          and await page.locator("button[data-act=wstart]").count() == 0,
          "Start opens the first exercise, the rest fold to a line with today's target")
    await page.click("button[data-act=wreset]"); await idle(page, 300)
    check(await page.locator("button[data-act=wstart]").count() == 1 and await page.locator(".exopen").count() == 0
          and not (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']")).get("t0"), "Undo start clears the start time and folds everything again")
    await page.click("button[data-act=wstart]"); await idle(page, 300)
    await page.click("button[data-act=finish]"); await idle(page, 300)
    check(await page.locator("button[data-act=wreset]").count() == 1, "A finished workout can still be reset")
    await page.click("button[data-act=wreset]"); await idle(page, 300)
    check(await page.locator("button[data-act=wstart]").count() == 1 and "finished" not in (await page.inner_text("#app")).lower(), "Reset reopens a finished workout")
    await page.click("button[data-act=wstart]"); await idle(page, 300)
    await page.click("button.exrow[data-i='1']"); await idle(page, 200)
    rep = "input[data-w='1'][data-s='0'][data-f=r]"
    await page.click("button[data-act=step][data-i='1'][data-f=r][data-v='1']")
    up = await page.input_value(rep)
    await page.click("button[data-act=step][data-i='1'][data-f=r][data-v='-1']")
    check(up == "12" and await page.input_value(rep) == "11", "The + and − buttons start from the target")
    await page.click("button[data-act=setdone][data-i='1'][data-j='0']"); await idle(page, 300)
    done = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][1]["sets"][0]
    check(done["w"] == 40 and done["r"] == 11 and done["d"], "Tapping Done on an empty set logs the target")
    check("set 2 of 3" in (await page.inner_text(".exopen")).lower(), "Done moves on to the next set")
    # Plates: Smith lifts show what goes on each side (total minus the 25 lb bar), hack squat counts plates only.
    check(await page.evaluate("JSON.stringify([platesText({n:'Smith squat'},175), platesText({n:'Incline Smith press'},145), platesText({n:'Hack squat'},140), platesText({n:'Calf raise',note:'Smith, toes on a plate.'},165), platesText({n:'Smith bench press'},25), platesText({n:'Smith row'},26), platesText({n:'Lat pulldown'},160), platesText({n:'Smith shoulder press'},95), platesText({n:'Smith row'},65), platesText({n:'Smith squat'},225)])")
          == '["25 lb bar + 45 + 25 + 5 each side","25 lb bar + 45 + 10 + 5 each side","45 + 25 each side","25 lb bar + 45 + 25 each side","Just the 25 lb bar","","","25 lb bar + 25 + 10 each side","25 lb bar + two 10s each side","25 lb bar + two 45s + 10 each side"]', "Plate breakdown for Smith, hack squat and calf raise; repeated plates counted in words; nothing for other lifts")
    check(await page.inner_text("#pl1") == "", "A cable lift shows no plates")
    await page.evaluate("(()=>{const w=curWorkout();w.ex[1].n='Smith bent-over row';putWorkout(w);render()})()"); await idle(page, 200)
    before = await page.inner_text("#pl1")
    await page.click("button[data-act=step][data-i='1'][data-f=w][data-v='5']"); await idle(page, 100)
    check(before == "25 lb bar + 5 + 2.5 each side" and await page.inner_text("#pl1") == "25 lb bar + 10 each side", "The plates line follows the weight on the set you're on")
    await page.click("button[data-act=step][data-i='1'][data-f=w][data-v='-5']"); await idle(page, 100)
    await page.evaluate("(()=>{const w=curWorkout();w.ex[1].n='Cable curl';w.ex[1].sets[1].w='';putWorkout(w);render()})()"); await idle(page, 300)
    # Names match ignoring capitals and spaces, and a typed swap snaps to the spelling already in use.
    nm = await page.evaluate("""(()=>{const k='lat  pulldown ';const a=!!lastFor(k,today(),wid(today(),'a')),b=liftHistory(k,today()).length>0;
      const D=addDays(today(),-1);S.workouts[D+'_y']={date:D,prog:'y',ex:[{n:'LAT PULLDOWN',sets:[{w:100,r:8,d:true}]}]};
      const c=liftNames().filter(n=>sameLift(n,'lat pulldown')).length;
      S.workouts[D+'_y']={date:D,prog:'y',ex:[...S.workouts[D+'_y'].ex,{n:'Smith bent-over row',sets:[{w:135,r:8,d:true}]},{n:'Pull-ups',sets:[{w:'',r:8,d:true}]},{n:'DB shoulder press',sets:[{w:40,r:8,d:true}]}]};
      const e=[canonLift('smith bent over row'),canonLift('pullup'),canonLift('Dumbbell shoulder press'),!!lastFor('smith  bent over rows',today(),wid(today(),'a')),
        sameLift('Chest press machine','Chest press'),sameLift('Hack squat','Smith squat'),sameLift('Cable cross','Cable crossover')];delete S.workouts[D+'_y'];
      return JSON.stringify([a,b,c,canonLift(k),canonLift('  Brand new  lift '),...e])})()""")
    check(nm == '[true,true,1,"Lat pulldown","Brand new lift","Smith bent-over row","Pull-ups","DB shoulder press",true,true,false,false]',
          "Exercise names match ignoring capitals, spaces, hyphens, plurals, 'machine' and DB; a swap snaps to the existing name")
    # Swapping in a lift that's already in the program brings its own reps, rest and note; swapping back restores the slot's.
    await page.evaluate("window.__keepOpen2=S.exOpen;S.exOpen=1;S.swap=1;render()"); await idle(page, 200)
    order = await page.eval_on_selector_all(".banner .row button", "b => b.map(x => x.dataset.act + (x.classList.contains('primary') ? '*' : ''))")
    check(order[:3] == ["swapall", "swapone*", "exdel"], "Swap shows Always, Today only (the main button) and Remove exercise, in that order")
    # The picker lists lifts for the same main muscle (yours first, then more the gym has), plus Other to type a new one.
    opts = await page.eval_on_selector_all("#swapsel option", "o => o.map(x => x.value)")
    check("Preacher curl machine" in opts and "Lat pulldown" not in opts and "Cable curl" not in opts and opts[-1] == "__new"
          and not await page.is_visible("#swapname"), "Swap picks from same-muscle lifts, with Other at the end and no typing box until you pick it")
    check(await page.locator("textarea[data-wnote]").count() == 0 and "Session notes" not in await page.inner_text("#app"), "The workout has no session notes box")
    prev1 = await page.inner_text(".swapprev")
    await page.select_option("#swapsel", "Preacher curl machine"); await idle(page, 150)
    prev2 = await page.inner_text(".swapprev")
    check(prev1.startswith("Today only:") and "Preacher curl machine" not in prev1 and prev2.startswith("Today only:") and " × " in prev2 and "rest" in prev2,
          "Before you swap, a line under the picker says the sets, reps and rest you'd get, and it follows your pick")
    await page.select_option("#swapsel", "__new"); await idle(page, 150)
    check("keeps this slot" in await page.inner_text(".swapprev"), "Picking Other says a new lift keeps the slot's sets")
    await page.fill("#swapname", "lat pulldown"); await page.click("button[data-act=swapone][data-i='1']"); await idle(page, 300)
    e1 = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][1]
    await page.evaluate("S.swap=1;render()"); await idle(page, 200)
    await page.select_option("#swapsel", "__new"); await idle(page, 150)
    await page.fill("#swapname", "cable curl"); await page.click("button[data-act=swapone][data-i='1']"); await idle(page, 300)
    e2 = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][1]
    await page.evaluate("S.swap=1;render()"); await idle(page, 200)
    await page.select_option("#swapsel", "Preacher curl machine"); await idle(page, 150)
    await page.click("button[data-act=swapone][data-i='1']"); await idle(page, 300)
    e3 = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][1]["n"]
    await page.evaluate("S.swap=1;render()"); await idle(page, 200)
    back = await page.eval_on_selector_all("#swapsel option", "o => o.map(x => x.value)")
    await page.select_option("#swapsel", "Cable curl"); await idle(page, 150)
    await page.click("button[data-act=swapone][data-i='1']"); await idle(page, 300)
    e4 = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][1]
    check(e3 == "Preacher curl machine" and "Cable curl" in back and e4["n"] == "Cable curl" and e4["r"] == "10-12" and len(e4["sets"]) == 3,
          "Picking a lift from the list swaps to it, and the list offers the original back")
    # Add exercise picks from a list too: your lifts not already in this workout, then the gym's by muscle, then Other.
    keepw = await page.evaluate("JSON.stringify(curWorkout())")
    await page.click("button[data-act=axopen]"); await idle(page, 150)
    groups = await page.eval_on_selector_all("#axsel optgroup", "g => g.map(x => x.label)")
    opts = await page.eval_on_selector_all("#axsel option", "o => o.map(x => x.value)")
    inw = await page.evaluate("curWorkout().ex.map(x=>x.n)")
    await page.select_option("#axsel", "Face pull"); await idle(page, 150)
    filled = [await page.input_value("#axs"), await page.input_value("#axr")]
    await page.click("button[data-act=axadd]"); await idle(page, 300)
    added = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][-1]
    await page.click("button[data-act=axopen]"); await idle(page, 150)
    await page.select_option("#axsel", "__new"); await idle(page, 150)
    await page.fill("#axn", "face  PULLS"); await page.click("button[data-act=axadd]"); await idle(page, 300)
    typed = (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']"))["ex"][-1]["n"]
    check("Rear delts" in " ".join(groups) and opts[-1] == "__new" and not any(n in opts for n in inw) and filled == ["3", "12-20"]
          and added["n"] == "Face pull" and added["r"] == "12-20" and added["rest"] == 90 and typed == "Face pull",
          "Add exercise picks from your lifts and the gym's by muscle (none already in the workout), fills sets and reps, and Other still matches names")
    await page.evaluate(f"(()=>{{putWorkout(JSON.parse({json.dumps(keepw)}));S.exOpen=null;render()}})()"); await idle(page, 200)
    check(e1["n"] == "Lat pulldown" and e1["r"] == "8-12" and e1["rest"] == 90 and e1["note"].startswith("Once you hit")
          and e2["n"] == "Cable curl" and e2["r"] == "10-12" and e2["rest"] == 60 and len(e2["sets"]) == 3,
          "A swap to a lift in the program uses its own rep range, rest and note")
    await page.evaluate("S.exOpen=window.__keepOpen2;render()"); await idle(page, 200)
    # Warm-ups: heavy lifts get one set at about 70% × 5 of today's target; light lifts get none.
    wu = await page.evaluate("""(()=>{const st=()=>[{w:'',r:'',d:false}];
      const w={prog:'zz',ex:[{n:'Smith squat',rest:180,sets:st()},{n:'Hack squat',rest:180,sets:st()},{n:'Leg curl',rest:90,sets:st()},{n:'Seated DB shoulder press',rest:150,sets:st()}]};
      const f=(i,t)=>JSON.stringify(warmupFor(w,i,t));
      return [f(0,175),f(1,140),f(2,100),f(3,50),warmPlates({n:'Smith squat'},90),warmLine(w,0,[{w:175,r:6}]).includes('125 × 5'),warmLine(w,0,null).includes('1 light set'),
        fixedNote({rest:150,note:'Bench on notch 4. Warm up 25s a side × 10 first (don’t log it). Log total: plates on both sides + 25 lb bar.'}),
        fixedNote({rest:90,note:'Alternating arms. Warm up with 30s first (don’t log it). Log per dumbbell.'}).includes('Warm up')]})()""")
    check(wu == ['[{"w":125,"r":5}]', '[{"w":100,"r":5}]', 'null', '[{"w":35,"r":5}]',
                 '25 + 5 + 2.5 each side', True, True, 'Bench on notch 4. Log total: plates on both sides + 25 lb bar.', True],
          "Warm-ups: one set at about 70% x 5 of today's target on heavy lifts, none on light lifts")
    # The warm-up set has Done, which ticks it off and starts a 90 s rest before the first work set.
    await page.evaluate("""(()=>{const st=()=>[{w:'',r:'',d:false}];const w={date:today(),prog:'zz',ex:[{n:'Smith squat',rest:180,sets:st()}]};
      window.__ww=w;const d=document.createElement('div');d.id='wtest';d.innerHTML=warmLine(w,0,[{w:175,r:6}]);document.querySelector('#app').prepend(d)})()""")
    btns = await page.eval_on_selector_all("#wtest button[data-act=warmgo]", "b => b.map(x => x.dataset.v)")
    await page.click("#wtest button[data-act=warmgo]"); await idle(page, 150)
    t1 = await page.inner_text("#tleft")
    await page.evaluate("""(()=>{const d=document.createElement('div');d.id='wtest';d.innerHTML=warmLine(window.__ww,0,[{w:175,r:6}]);document.querySelector('#app').prepend(d)})()""")
    left = await page.eval_on_selector_all("#wtest button[data-act=warmgo]", "b => b.length")
    ticks = await page.locator("#wtest .warmok").count()
    check(btns == ["90"] and t1 in ("1:30", "1:29") and left == 0 and ticks == 1,
          "The warm-up set's Done ticks it off and starts a 90 s rest before the first work set")
    await page.evaluate("stopTimer(); S.warmDone = {}; render()"); await idle(page, 100)
    # Tired from earlier work: a lift under target after an earlier same-muscle lift went 2+ reps over doesn't lower next time.
    tired = await page.evaluate("""(()=>{const D=k=>addDays(today(),-k),keep=clone(S.workouts);
      const A=sets=>({n:'Smith bench press',s:3,r:'6-10',rest:150,sets}),B=sets=>({n:'Chest press machine',s:3,r:'8-12',rest:90,sets});
      const ds=(w,rs)=>rs.map(r=>({w,r,d:true}));
      S.workouts[D(9)+'_x']={date:D(9),prog:'x',updated:1,ex:[A(ds(135,[8,8,8])),B(ds(100,[10,10,10]))]};
      const run=(a,b)=>{const w={date:D(2),prog:'zz',ex:[A(ds(135,a)),B(ds(100,b))]};S.workouts[D(2)+'_zz']=w;markTired(w);return w};
      const same=musFor('Smith bench press').p.some(k=>musFor('Chest press machine').p.includes(k));
      let w=run([10,10,10],[9,8,8]);const r1=JSON.stringify(w.tired||null);
      const last=lastFor('Chest press machine',today()).date===D(9),stall=liftHistory('Chest press machine',today()).filter(x=>x.skip).length;
      const card=exCard(w,D(2)+'_zz',1,true).includes('Tired from Smith bench press earlier');
      const r2=JSON.stringify(run([9,8,8],[9,8,8]).tired||null);
      const r3=JSON.stringify(run([10,10,10],[11,10,10]).tired||null);
      S.workouts[D(5)+'_y']={date:D(5),prog:'y',updated:2,ex:[B(ds(100,[9,8,8]))],tired:{[liftKey('Chest press machine')]:'Smith bench press'}};
      const r4=JSON.stringify(run([10,10,10],[9,8,8]).tired||null);
      S.workouts=keep;return [same,r1,last,stall,card,r2,r3,r4]})()""")
    check(tired == [True, '{"chestpress":"Smith bench press"}', True, 1, True, 'null', 'null', 'null'],
          "A lift under target after extra work on an earlier same-muscle lift is marked, skipped for next time and stalls, and only once in a row")
    # Off days: two sets under target on the first lift asks whether to take it easier; the choice only changes today.
    await page.evaluate("""(()=>{const w=curWorkout();window.__keepEx=clone(w.ex);window.__keepOpen=S.exOpen;const D=k=>addDays(today(),-k);
      const sq=sets=>({n:'Smith squat',s:3,r:'6-10',rest:180,sets});
      S.workouts[D(7)+'_x']={date:D(7),prog:'x',ex:[sq([{w:165,r:8,d:true},{w:165,r:8,d:true},{w:165,r:8,d:true}])]};
      w.ex=[sq([{w:165,r:6,d:true},{w:165,r:6,d:true},{w:'',r:'',d:false}]),{n:'Cable curl',s:3,r:'10-12',rest:60,sets:[{w:40,r:10,d:true},{w:'',r:'',d:false}]}];
      S.exOpen=0;putWorkout(w);render()})()"""); await idle(page, 300)
    check("off day?" in (await page.inner_text("#app")).lower(), "Two sets 2+ reps under target asks whether it's an off day")
    await page.click("button[data-act=offday][data-v=light]"); await idle(page, 300)
    off = await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']")
    tg = await page.evaluate("JSON.stringify([targetOf(curWorkout(),wid(today(),'a'),curWorkout().ex[0]).tg.map(t=>t.w), setDefault(curWorkout(),0,2).w, targetOf(curWorkout(),wid(today(),'a'),curWorkout().ex[1]).tg])")
    check(off.get("off") == "light" and tg.startswith("[[145,145,145],145,") and "off day?" not in (await page.inner_text("#app")).lower(),
          "Lighter weight takes whole jumps off the heavy lift (165 → 145) and the card goes away")
    check(await page.evaluate("JSON.stringify(targetOf(curWorkout(),wid(today(),'a'),curWorkout().ex[1]).tg.map(t=>t.w))") == "[40,40]", "Isolation lifts keep their weight on a lighter day")
    await page.click("#undo"); await idle(page, 300)
    check(not (await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']")).get("off"), "Undo takes the off day back")
    ramp = await page.evaluate("""(() => { const w=curWorkout(),D=n=>addDays(today(),-n),bp=sets=>({n:'Smith bench press',s:3,r:'8-10',rest:150,sets});
      const keep=S.workouts[D(7)+'_x'],ex=w.ex;
      S.workouts[D(7)+'_x']={date:D(7),prog:'x',ex:[bp([{w:95,r:8,d:true},{w:115,r:8,d:true},{w:115,r:8,d:true}])]};
      w.ex=[bp([{w:95,r:9,d:true},{w:'',r:'',d:false},{w:'',r:'',d:false}])];const a=setDefault(w,0,1).w,pa=platesLine(w,0,1);
      w.ex[0].sets[0].w=85;const b=setDefault(w,0,1).w;w.ex[0].sets=[{w:115,r:9,d:true},{w:115,r:9,d:true},{w:'',r:'',d:false}];const c=setDefault(w,0,2).w;
      S.workouts[D(7)+'_x']=keep;w.ex=ex;return JSON.stringify([a,pa,b,c])})()""")
    check(ramp == '[115,"25 lb bar + 45 each side",105,115]', "When the plan steps up between sets (95 then 115), the next set, Done and the plates use 115, and a change you made shifts it")
    await page.click("button[data-act=offday][data-v=sets]"); await idle(page, 300)
    w = await page.evaluate(f"window.__docs['workouts/{ago(0)}_a']")
    check(w.get("off") == "sets" and [len(e["sets"]) for e in w["ex"]] == [2, 1],
          "Fewer sets drops the last open set of each exercise, never a done one")
    nxt = await page.evaluate("""(()=>{const D=k=>addDays(today(),-k);const keep=S.workouts[D(7)+'_x'];
      S.workouts[D(3)+'_x']={date:D(3),prog:'x',off:'light',ex:[{n:'Smith squat',s:3,r:'6-10',rest:180,sets:[{w:145,r:8,d:true}]}]};
      const a=lastFor('Smith squat',today(),wid(today(),'a')).sets[0].w;delete S.workouts[D(7)+'_x'];
      const b=lastFor('Smith squat',today(),wid(today(),'a')).sets[0].w;S.workouts[D(7)+'_x']=keep;return JSON.stringify([a,b])})()""")
    check(nxt == "[165,145]", "Next time aims from the last normal session; an off day counts only when there is nothing else")
    await page.evaluate("""(()=>{const w=curWorkout();w.ex=window.__keepEx;delete w.off;const D=k=>addDays(today(),-k);
      delete S.workouts[D(7)+'_x'];delete S.workouts[D(3)+'_x'];S.exOpen=window.__keepOpen;putWorkout(w);render()})()"""); await idle(page, 300)
    # Rest alert: leaving the app mid-rest asks the server to push when it ends; coming back cancels it.
    await page.evaluate("TM.ep = 'https://push.example.com/abcdefghij'; startTimer(60); window.__calls.length = 0")
    hide = "(h) => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => h}); document.dispatchEvent(new Event('visibilitychange')); }"
    await page.evaluate(hide, True); await idle(page, 300)
    check(await page.evaluate("window.__calls.some(c => c[0] === 'fn' && c[1] === 'rest-alert')"), "Leaving the app mid-rest asks for a Rest done alert")
    await page.evaluate(hide, False); await idle(page, 300)
    check(await page.evaluate("window.__calls.some(c => c[0] === 'push_subs')"), "Coming back to the app cancels the alert")
    await page.evaluate("stopTimer(); TM.ep = undefined")
    await page.click("button[data-act=cardio]"); await idle(page, 300)
    check((await page.evaluate(f"window.__docs['days/{ago(0)}']")).get("cardio") == 20 and "done · 20 min" in (await page.inner_text("#app")).lower(), "The cardio card logs 20 minutes in one tap")
    await page.click("button[data-act=cardio]"); await idle(page, 300)
    check(not (await page.evaluate(f"window.__docs['days/{ago(0)}']")).get("cardio"), "Remove clears the cardio, with undo")
    # Away for a while: coming back lands on the top of Today. A short break leaves you where you were.
    vis = "(v) => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => v}); document.dispatchEvent(new Event('visibilitychange')); }"
    await page.evaluate(vis, "hidden"); await page.evaluate("hiddenAt = Date.now() - 2 * 60000"); await page.evaluate(vis, "visible"); await idle(page, 300)
    check(await page.evaluate("S.tab") == "workout", "A short break keeps you on the same tab")
    await page.evaluate(vis, "hidden"); await page.evaluate("hiddenAt = Date.now() - 11 * 60000"); await page.evaluate("scrollTo(0, 200)"); await page.evaluate(vis, "visible"); await idle(page, 300)
    check(await page.evaluate("S.tab") == "today" and await page.evaluate("scrollY") == 0, "After 10+ minutes away you land on the top of Today")
    await page.click("nav button[data-tab=today]"); await idle(page, 300)
    await page.click("nav button[data-tab=workout]"); await until(page, "(t => t >= 0 && t < 300)(document.querySelector('.exopen').getBoundingClientRect().top)", 1000)
    top = await page.evaluate("document.querySelector('.exopen').getBoundingClientRect().top")
    check(0 <= top < 300, "The Workout tab scrolls to the open exercise, not the top")
    await page.click("button.exrow[data-i='0']"); await idle(page, 200)
    await page.fill("input[data-w='0'][data-s='0'][data-f=w]", "125"); await page.fill("input[data-w='0'][data-s='0'][data-f=r]", "10")
    await page.click("button[data-act=setdone]"); await idle(page, 300)
    check("New best: Lat pulldown 125×10" in await page.inner_text("#toast"), "Beating your best shows a toast")
    box = await page.evaluate("(()=>{const r=document.querySelector('#toast').getBoundingClientRect(),t=document.querySelector('#timer');return [r.top,r.bottom,innerHeight,t?t.getBoundingClientRect().top:null]})()")
    await page.screenshot(path="/tmp/toast.png")
    check(box[0] >= 0 and box[1] < box[2] * 0.2 and (box[3] is None or box[1] < box[3]),
          "The toast shows at the top, clear of the rest timer and the sets")
    await page.click("button[data-act=finish]"); await idle(page, 300)
    check("new bests: lat pulldown 125×10" in (await page.inner_text("#app")).lower(), "The finish summary lists the new best")

    await page.click("nav button[data-tab=progress]"); await idle(page, 300)
    app = (await page.inner_text("#app")).lower()
    check(await page.locator(".seg[role=tablist] button").count() == 3 and "records" in app and "bodyweight" not in app and "the board" not in app,
          "Progress is split into Body, Lifts and Friends, and opens on Lifts once you have logged lifts")
    await page.click("button[data-act=psec][data-v=body]"); await idle(page, 300)
    app = (await page.inner_text("#app")).lower()
    check("you reached 170 lbs" in app and "start a mini-cut" in app, "Reaching the goal weight offers the next phase")
    await page.evaluate("document.body.style.minHeight = '3000px'; window.scrollTo(0, 800)"); await idle(page, 200)
    await page.click("nav button[data-tab=progress]"); await until(page, "scrollY < 5", 1200)
    check(await page.evaluate("scrollY") < 5, "Tapping the tab you're on glides back to the top")
    await page.evaluate("document.body.style.minHeight = ''")
    png = __import__("base64").b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
    for stamp in ("a", "b"):
        await page.set_input_files("#photofile", {"name": f"{stamp}.png", "mimeType": "image/png", "buffer": png})
        await until(page, f"(window.__lastUpload || {{}}).path?.includes('_front_') && document.querySelectorAll('.pcompare img').length >= {1 if stamp == 'a' else 2}", 3000)
    up = await page.evaluate("window.__lastUpload")
    check(up["path"].startswith(f"u1/{ago(0)}_front_") and up["path"].endswith(".jpg") and up["type"] == "image/jpeg"
          and await page.locator(".pcompare img").count() == 2,
          "A progress photo is shrunk to a JPEG, stored in your own folder, and shown first against latest")
    await page.click("button[data-act=photoall]"); await idle(page, 150)
    await page.click("button[data-act=photodel]"); await idle(page, 150)
    still = len(await page.evaluate("window.__photos"))
    await page.click("button[data-act=photodel]"); await idle(page, 400)
    check(still == 2 and len(await page.evaluate("window.__photos")) == 1, "Deleting a photo takes two taps")
    app = (await page.inner_text("#app")).lower()
    check("goal physique" in app and '40" +0.5"' in app and '14.25" +0.25"' in app and "next measurement" in app and "last 7 days" in app,
          "Goal physique shows the tape, latest against first")
    await page.click("button[data-act=phase][data-i='0']"); await idle(page, 300)
    s = await settings(page)
    check(s["profile"]["goal"] == "cut" and s["cal"] == 1750 and s["pro"] == 170 and s["goal"] == 162 and s["phaseStart"] == ago(0),
          "Choosing a mini-cut sets the new calorie, protein and goal-weight targets")
    await page.click("button[data-act=checkshow]"); await idle(page, 200)
    check("week check-in" in (await page.inner_text("#app")).lower(), "The check-in can be reopened from Progress")

    await page.click("button[data-act=psec][data-v=lifts]"); await idle(page, 300)
    app = (await page.inner_text("#app")).lower()
    check("records" in app and "lifts this week" in app and "125×10" in app, "Lifts shows records and this week's lifts")
    rows = await page.evaluate("""[...document.querySelectorAll('.lwlist li')].map(l=>[l.querySelector('.grow').textContent,(l.querySelector('.lwset')||{}).textContent||''])""")
    check(["Lat pulldown", "125×10"] in rows, "This week's new bests list one lift per row, with the best set on the right")
    hswipe = """(dx) => { const el = document.querySelector('.seg'); const mk = (type, x) => new TouchEvent(type, {bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [new Touch({identifier: 1, target: el, clientX: x, clientY: 200})],
        changedTouches: [new Touch({identifier: 1, target: el, clientX: x, clientY: 200})]});
      el.dispatchEvent(mk('touchstart', 200)); el.dispatchEvent(mk('touchmove', 200 + dx / 2)); el.dispatchEvent(mk('touchend', 200 + dx)); }"""
    await page.evaluate(hswipe, -150); await idle(page, 400)
    check(await page.locator("button[data-v=friends].on").count() == 1, "Swiping left on Progress moves from Lifts to Friends")
    bswipe = """([x0, x1]) => { const el = document.body; const t = (type, x) => new TouchEvent(type, {bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [new Touch({identifier: 1, target: el, clientX: x, clientY: 600})],
        changedTouches: [new Touch({identifier: 1, target: el, clientX: x, clientY: 600})]});
      el.dispatchEvent(t('touchstart', x0)); el.dispatchEvent(t('touchend', x1)); }"""
    await page.evaluate(hswipe, -150); await idle(page, 400)
    check(await page.evaluate("S.tab") == "plan", "Swiping left past Friends moves on to Plan")
    await page.evaluate(bswipe, [100, 250]); await idle(page, 400)
    check(await page.evaluate("S.tab") == "progress" and await page.locator("button[data-v=friends].on").count() == 1,
          "Swiping right from Plan comes back to Progress on Friends")
    await page.evaluate(hswipe, 30); await idle(page, 300)
    check(await page.locator("button[data-v=friends].on").count() == 1, "A short sideways swipe does nothing")
    await page.evaluate(hswipe, 150); await idle(page, 400)
    check(await page.locator("button[data-v=lifts].on").count() == 1, "Swiping right moves back to Lifts")
    await page.evaluate("""() => { const el = document.body; const t = (type, x) => new TouchEvent(type, {bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [new Touch({identifier: 1, target: el, clientX: x, clientY: 600})],
        changedTouches: [new Touch({identifier: 1, target: el, clientX: x, clientY: 600})]});
      el.dispatchEvent(t('touchstart', 250)); el.dispatchEvent(t('touchend', 100)); }""")
    await idle(page, 400)
    check(await page.locator("button[data-v=friends].on").count() == 1, "Swiping in the empty space below the cards also changes section")
    # Between tabs: Today, Workout, Progress (Body, Lifts, Friends), Plan.
    await page.click("#nav button[data-tab=today]"); await idle(page, 300)
    sswipe = """([x0, x1]) => { const el = document.querySelector('.stage'); const r = el.getBoundingClientRect(), y = r.top + r.height / 2;
        const t = (type, x) => new TouchEvent(type, {bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [new Touch({identifier: 1, target: el, clientX: x, clientY: y})],
        changedTouches: [new Touch({identifier: 1, target: el, clientX: x, clientY: y})]});
      el.dispatchEvent(t('touchstart', x0)); el.dispatchEvent(t('touchend', x1)); }"""
    await page.evaluate(sswipe, [100, 250]); await idle(page, 300)
    check(await page.evaluate("S.tab") == "today" and await page.evaluate("S.dk") == ago(1), "Swiping right on Today's stage goes back a day")
    await page.evaluate(sswipe, [100, 250]); await idle(page, 300)
    check(await page.evaluate("S.dk") == ago(2), "And again, another day")
    await page.evaluate(sswipe, [300, 120]); await page.evaluate(sswipe, [300, 120]); await idle(page, 300)
    check(await page.evaluate("S.dk") == ago(0) and await page.evaluate("S.tab") == "today", "Swiping left on the stage comes forward to today")
    await page.evaluate(sswipe, [300, 120]); await idle(page, 300)
    check(await page.evaluate("S.dk") == ago(0) and await page.evaluate("S.tab") == "today", "It stops at today and doesn't change tabs")
    await page.evaluate(bswipe, [100, 250]); await idle(page, 300)
    check(await page.evaluate("S.tab") == "today", "Swiping right on Today stays put")
    await page.evaluate(bswipe, [300, 120]); await idle(page, 400)
    check(await page.evaluate("S.tab") == "workout", "Swiping left on Today moves to Workout")
    await page.evaluate(bswipe, [300, 120]); await idle(page, 400)
    check(await page.evaluate("S.tab") == "progress" and await page.locator("button[data-v=body].on").count() == 1,
          "Swiping left on Workout moves to Progress, on Body")
    await page.evaluate(bswipe, [100, 250]); await idle(page, 400)
    check(await page.evaluate("S.tab") == "workout", "Swiping right on Body goes back to Workout")
    await page.evaluate(bswipe, [5, 200]); await idle(page, 300)
    check(await page.evaluate("S.tab") == "workout", "A swipe that starts at the screen's edge is left to iOS")
    await page.click("#nav button[data-tab=today]"); await idle(page, 300)
    await page.evaluate("S.sheet='foods';render()"); await idle(page, 200)
    await page.evaluate(bswipe, [300, 120]); await idle(page, 300)
    check(await page.evaluate("S.tab") == "today" and await page.locator(".sheet").count() == 1, "No swiping between screens while a sheet is open")
    await page.evaluate("S.sheet=null;render()"); await idle(page, 200)
    await page.click("#nav button[data-tab=progress]"); await idle(page, 300)
    await page.click("button[data-act=psec][data-v=lifts]"); await idle(page, 300)
    heads = await page.eval_on_selector_all("#app h2", "h => h.map(x => x.textContent.trim().toLowerCase())")
    check(heads.index("sets per muscle") < heads.index("lifts") < heads.index("lifts this week") < heads.index("records"),
          "Lifts opens with the muscle figure, then the lift chart, then this week's lifts and records")
    await page.select_option("#liftsel", "Lat pulldown"); await idle(page, 200)
    check(await page.locator("button[data-act=lview][data-v=reps].on").count() == 1, "The lift chart shows reps by default")
    fold = await page.evaluate("""(()=>{const keep=liftsMoved;liftsMoved=()=>({up:Array.from({length:8},(_,i)=>'Lift '+i+' 100×10'),stuck:[]});
      const a=(liftsWeekCard(today()).match(/<li>/g)||[]).length;S.lwAll=true;const b=(liftsWeekCard(today()).match(/<li>/g)||[]).length;S.lwAll=false;liftsMoved=keep;return [a,b]})()""")
    check(fold == [5, 8], "A long list of new bests shows 5, with Show all for the rest")
    card = await page.inner_text(".card:has(#liftsel)")
    check("Total reps at your working weight" in card and "125" in card and "10 ·" in card and await page.locator(".card:has(#liftsel) svg text", has_text="lbs").count() >= 1,
          "The lift chart can show reps at the working weight, with every set at that weight listed")
    await page.click("button[data-act=lview][data-v=e1]"); await idle(page, 200)
    check("Estimated 1-rep max" in await page.inner_text(".card:has(#liftsel)"), "Est. 1RM switches the chart back")
    check("sets per muscle" in app and "lats" in app, "Lifts shows weekly sets per muscle")
    check(await page.locator("#firststeps").count() == 0, "Someone who has done the basics never sees the checklist")
    await page.click("svg.mfig-xl path[data-mus=lats]"); await idle(page, 200)
    app2 = (await page.inner_text("#app")).lower()
    check("this week: lat pulldown" in app2 and "in your plan: lat pulldown" in app2 and await page.locator("path.msel").count() == 2,
          "Tapping a muscle on the figure shows what trained it and what in the plan targets it")
    check(await page.evaluate("JSON.stringify([musFor('Cable woodchop').p, musFor('Hip adduction machine').p, musFor('Upright row').p, musFor('Smith squat').s])")
          == '[["obliques"],["adductors"],["sdelt","traps"],["hams","adductors"]]', "The figure knows obliques, inner thighs and more exercises")
    await page.click("ul.mlist button[data-act=focus][data-k=lats]"); await idle(page, 300)
    check((await settings(page)).get("focus") == ["lats"] and "lats under 10 sets. your plan has enough, so it’s the missed workouts" in (await page.inner_text("#app")).lower(),
          "Marking a focus muscle saves it and flags it when it's under 10 sets")

    # Suggestions never add or swap in a lift the program already has, counting close variants (single-arm, seated...).
    dup = await page.evaluate("""(()=>{const keep=S.settings.program;
      S.settings.program={days:{p:{t:'Pull',ex:[{n:'Face pull',s:3,r:'12-20',rest:60},{n:'Single-arm cable rear delt fly',s:3,r:'12-20',rest:60},{n:'Reverse pec deck',s:3,r:'12-20',rest:60}]}},order:['p'],sched:['p','rest','rest','rest','rest','rest','rest']};
      const r=[planHas('Cable rear delt fly'),planHas('reverse pec decks'),planHas('Cable fly'),planHas('Seated cable row'),
        (MOVES.rdelt||[]).find(x=>!planHas(x[0]))||null];S.settings.program=keep;return JSON.stringify(r)})()""")
    check(dup == '[true,true,false,false,null]', "Suggestions treat Cable rear delt fly as already in a plan with Single-arm cable rear delt fly, and offer nothing it already has")
    # The plan adapts: a focus muscle nothing trains gets a suggested lift, applied with one tap and undoable.
    check(await page.evaluate("Object.entries(MOVES).every(([m,list])=>list.every(x=>(musFor(x[0])||{p:[]}).p.includes(m)))"),
          "Every suggested move is mapped to the muscle it's suggested for")
    await page.click("svg.mfig-xl path[data-mus=quads]"); await idle(page, 200)
    await page.click(".banner button[data-act=focus][data-k=quads]"); await idle(page, 300)
    badge = await page.evaluate("(document.querySelector('#nav button[data-tab=plan] .navbadge')||{}).textContent||''")
    check(badge == str(await page.evaluate("suggestions().length")) and badge != "",
          "The Plan tab shows a count of waiting suggestions")
    await page.click("nav button[data-tab=plan]"); await idle(page, 300)
    plan_txt = (await page.inner_text("#app")).lower()
    check("suggested changes" in plan_txt and "add leg extension (3 × 10-15) to back day" in plan_txt and "add a set of lat pulldown" not in plan_txt,
          "Plan suggests a lift for a focus muscle the program doesn't train, and leaves well-covered ones alone")
    await page.click("button[data-act=sugdo]"); await idle(page, 300)
    ex = (await settings(page))["program"]["days"]["a"]["ex"]
    check(len(ex) == 3 and ex[2] == {"n": "Leg extension", "s": 3, "r": "10-15", "rest": 90} and "Plan updated" in await page.inner_text("#toast"),
          "Do it changes the program")
    await page.click("#undo"); await idle(page, 300)
    check(len((await settings(page))["program"]["days"]["a"]["ex"]) == 2, "Undo puts the program back")
    await page.click("button[data-act=sugskip]"); await idle(page, 300)
    check("suggested changes" not in (await page.inner_text("#app")).lower() and (await settings(page))["skipSug"] == {"add:quads": sunday},
          "Not now hides a suggestion for the week")
    check(await page.locator("#nav button[data-tab=plan] .navbadge").count() == 0, "The Plan count clears when nothing is waiting")
    await page.click("nav button[data-tab=today]"); await idle(page, 200)
    await page.fill("input[data-day=shoulders]", "48.5"); await idle(page, 1000)
    check((await page.evaluate(f"window.__docs['days/{ago(0)}']")).get("shoulders") == 48.5, "A measurement saves on the day's log")
    await page.click("nav button[data-tab=progress]"); await idle(page, 300)

    await until(page, f"(window.__board || []).some(r => r.user_id === 'u1' && r.week === '{sunday}' && r.workouts === 1)", 3500)
    await page.click("button[data-act=psec][data-v=friends]"); await idle(page, 500)
    app = (await page.inner_text("#app")).lower()
    mine = [r for r in await page.evaluate("window.__board") if r["user_id"] == "u1" and r["week"] == sunday]
    check("sam" in app and "pablo" in app and len(mine) == 1 and mine[0]["workouts"] == 1 and mine[0]["protein_days"] == 0,
          "Friends shows you next to your friend, with only weekly totals shared")
    check(set(mine[0]) <= {"user_id", "week", "name", "workouts", "protein_days", "steps", "strength", "updated_at",
                           "planned", "last_workout", "last_title"}
          and mine[0]["planned"] == 7 and mine[0]["last_title"] == "Back day" and mine[0]["last_workout"] == ago(0),
          "Nothing else is sent to the board")
    h2h = (await page.inner_text(".h2h")).lower().split()
    check(h2h == ["3", "sam", "0", "you"] and "season · 1 week" in app and "sam 1 · you 0" in app,
          "Head to head scores this week line by line and keeps a season count of weeks won")
    check("team goal" in app and "sam 3/3 ✓" in app and "pablo 1/7" in app and "6 workouts to go" in app,
          "The board shows the shared weekly goal")

    await page.click("#me"); await idle(page, 300)
    await page.click("#acboard"); await idle(page, 300)
    check(not [r for r in await page.evaluate("window.__board") if r["user_id"] == "u1"] and (await settings(page)).get("board") is False,
          "Turning sharing off removes you from the board")
    await page.click("button[data-act=stepnew]"); await idle(page, 300)
    app = await page.inner_text("#app")
    check("reminders" not in app.lower(), "Reminders stay hidden until the push key is set")
    check("Get Contents of URL" in app and "/rest/v1/rpc/log_step_samples" in await page.content() and "tok_" in await page.content()
          and "Calculate Statistics" not in app and "Source" in app,
          "Automatic steps shows the Shortcut steps, URL and token")
    check("Type is Sleep" in app and "Track Sleep with Apple Watch" in app and "/rest/v1/rpc/log_sleep" in await page.content(), "Setup also shows how to add Apple Watch sleep")
    await page.click("button[data-act=stepdone]"); await idle(page, 200)
    check("Automatic steps are on" in await page.inner_text("#app") and "Type is Sleep" not in await page.inner_text("#app"),
          "Automatic steps shows as on afterwards")
    await page.click("button[data-act=sleephelp]"); await idle(page, 200)
    app = await page.inner_text("#app")
    check("Type is Sleep" in app and "Has any value".lower() in app.lower() and "p_samples" in app and "/rest/v1/rpc/log_sleep" in await page.content() and "tok_" not in await page.content(),
          "Add sleep shows the sleep steps for an existing Shortcut, without showing a token again")
    await page.click("button[data-act=sleephelp]"); await idle(page, 200)
    await page.click("button[data-act=stepshelp]"); await idle(page, 200)
    app = await page.inner_text("#app")
    check("Delete the Calculate Statistics" in app and "in the last 2 days" in app and "p_samples" in app and "/rest/v1/rpc/log_step_samples" in await page.content()
          and "tok_" not in await page.content(), "Update steps for Apple Watch shows how to change an existing Shortcut, without a token")
    await page.click("button[data-act=stepshelp]"); await idle(page, 200)
    await page.click("button[data-act=stepoff]"); await idle(page, 300)
    check("set up automatic steps" in (await page.inner_text("#app")).lower(), "Automatic steps can be turned off")

    # ---- no signal ----
    await page.click("nav button[data-tab=today]"); await idle(page, 200)
    await page.evaluate("sessionStorage.setItem('mockoffline','1')")
    await page.fill("input[data-day=weight]", "172.4"); await idle(page, 1800)
    today_doc = f"window.__docs['days/{ago(0)}']||{{}}"
    check("Offline" in await page.inner_text("#status") and (await page.evaluate(today_doc)).get("weight") != 172.4
          and "couldn’t save" not in (await page.inner_text("#app")).lower(), "With no signal, a change is kept on the phone without an error")
    await page.reload(); await idle(page, 900)
    check(not await page.evaluate("document.body.classList.contains('signedout')")
          and await page.input_value("input[data-day=weight]") == "172.4" and await page.locator("#hero .ring").count() == 3,
          "The app reopens with no signal, showing your data and the unsent change")
    await page.evaluate("sessionStorage.removeItem('mockoffline'); window.dispatchEvent(new Event('online'))")
    await idle(page, 5500)
    doc = await page.evaluate(today_doc)
    check(doc.get("weight") == 172.4 and doc.get("food") and "Saved" in await page.inner_text("#status"),
          "Back online, the change is sent and nothing else in that day is lost")


async def ordinary_days(browser, errors):
    """Midnight, sessions done off schedule, half portions, and the phone closing the app mid-rest."""
    today = datetime.date.today()
    ago = lambda n: (today - datetime.timedelta(days=n)).isoformat()
    day = lambda t, *names: {"t": t, "ex": [{"n": n, "s": 2, "r": "8-12", "rest": 90} for n in names]}
    sets = lambda n, w: {"n": n, "s": 2, "r": "8-12", "rest": 90, "sets": [{"w": w, "r": 10, "d": True}] * 2}
    seed = {"settings/main": {"cal": 2400, "pro": 150, "goal": 170, "focus": [], "welcomed": True, "program": {
                "days": {"a": day("Pull </select><img id=xss src=x>", "Lat pulldown"), "b": day("Leg day", "Leg press")},
                "order": ["a", "b"], "sched": ["a"] * 7}},
            f"workouts/{ago(3)}_b": {"date": ago(3), "prog": "b", "title": "Leg day", "done": True, "updated": 1, "ex": [sets("Leg press", 300)]}}
    page = await new_page(browser, errors, seed)
    await page.goto(URL); await idle(page, 300); await sign_in(page)
    app = lambda: page.inner_text("#app")

    # Midnight passes with the app open on "today".
    await page.evaluate("dayNow = S.dk = S.wd = addDays(today(), -1); S.wp = 'a'; rollDay()")
    check(await page.evaluate("S.dk === today()") and await page.inner_text(".daynav b") == "Today", "When the day changes, Today moves to the new day")
    await page.click("nav button[data-tab=workout]"); await idle(page, 200)
    check(await page.input_value("#wdate") == ago(0), "The Workout tab opens the new day too")
    check(await page.locator("#xss").count() == 0 and "</select>" in await page.inner_text("#wprog"), "A day name with symbols in it shows as plain text")
    await page.click("button[data-act=wstart]"); await idle(page, 200)
    await page.evaluate("dayNow = addDays(today(), 1); S.wd = dayNow; S.workouts[wid(S.wd, 'a')] = Object.assign(clone(curWorkout()), {date: S.wd, updated: Date.now(), t0: 1}); rollDay()")
    check(await page.evaluate("S.wd") == ago(-1), "A workout still going at midnight stays on the day it started")
    await page.evaluate("delete S.workouts[wid(S.wd, 'a')]; S.wd = today(); S.wp = null; render()")

    # A session done on a day the plan had something else.
    await page.fill("#wdate", ago(3)); await page.dispatch_event("#wdate", "change"); await idle(page, 200)
    check(await page.input_value("#wprog") == "b" and "2 of 2 sets" in await app(), "Picking a past date opens the session you did, not the one planned")
    await page.click("nav button[data-tab=today]")
    for _ in range(3):
        await page.click("button[data-act=day][data-v='-1']")
    check("leg day" in (await app()).lower() and "see workout" in (await app()).lower(), "Today shows that session's name for that day")
    await page.click("button[data-act=gotoday]"); await idle(page, 200)

    # Half portions, from the estimate through to the log.
    await page.evaluate("S.sample = {estimate: async () => ({items: [{n: 'Burrito', c: 900, p: 40, q: 0.5}, {n: 'Chips', c: 200, p: 2, q: 1}], note: ''})}; S.snapTxt = 'half a burrito'; S.sheet = 'foods'; runSnap()")
    await until(page, "document.querySelector('#snaptot')", 2000)
    check("650 cal" in await page.inner_text("#snaptot"), "An estimate for half a burrito counts half")
    await page.fill("input[data-sn='0'][data-sf=q]", "0.75"); await page.fill("input[data-sn='1'][data-sf=q]", "0")
    check("675 cal" in await page.inner_text("#snaptot"), "The total follows your edits")
    await page.click("button[data-act=snapadd]"); await idle(page, 300)
    food = (await page.evaluate("__docs['days/' + today()]"))["food"]
    check([(f["n"], f["q"]) for f in food] == [("Burrito", 0.75)], "Part portions are logged as entered, and 0 leaves a food out")

    # A long note on an exercise.
    note = page.locator(".exnote")
    await page.evaluate("(()=>{const s=clone(cfg());s.program.days.a.ex[0].note='Lean back a little and pull to the top of your chest. '.repeat(3);putSettings(s);render()})()")
    await page.click("button[data-act=startw]"); await idle(page, 200)
    cut = (await note.bounding_box())["height"]
    await note.click()
    opened = (await note.bounding_box())["height"]
    await note.press("Enter")
    check(opened > cut * 1.8 and (await note.bounding_box())["height"] == cut, "Tapping a long exercise note opens it in full, and again closes it")

    # The rest timer.
    for _ in range(2):
        await page.fill(".setnow input[data-f=w]", "100"); await page.fill(".setnow input[data-f=r]", "10")
        await page.click(".setnow button[data-act=setdone]"); await idle(page, 200)
        if _ == 0:
            check(await page.locator("#timer.show").count() == 1, "Rest starts after a set")
            await page.reload(); await until(page, "S.synced", 5000)
            check(await page.locator("#timer.show").count() == 1 and await page.evaluate("S.tab") == "today" and 60 < await page.evaluate("(TM.end - Date.now()) / 1000") <= 90,
                  "If the phone closes the app mid-rest, the timer is still running when it opens again")
            await page.click("nav button[data-tab=workout]"); await idle(page, 200)
    check(await page.locator("#timer.show").count() == 0 and await page.evaluate("LS.get(lsKey('rest'))") is None, "No rest after the last set of the workout")
    await page.context.close()


async def looking_back(browser, errors):
    """Over a year of logs: the history calendar, food search, the longer weight chart, daily burn and the summary."""
    today = datetime.date.today()
    ago = lambda n: (today - datetime.timedelta(days=n)).isoformat()
    ex = lambda n, w, reps: {"n": n, "s": 3, "r": "8-12", "rest": 90, "sets": [{"w": w, "r": r, "d": r > 0} for r in reps]}
    session = lambda n, prog, title, *lifts: {"date": ago(n), "prog": prog, "title": title, "done": True, "ex": list(lifts), "t0": 1000, "t1": 1000 + 52 * 60000, "updated": 1}
    seed = {"settings/main": {"cal": 2700, "pro": 150, "goal": 190, "focus": [], "welcomed": True, "profile": {"goal": "bulk", "sex": "m", "age": 30, "ft": 5, "inch": 10, "exp": "old"},
                "presets": [{"g": "Meals", "n": "Chicken bowl", "c": 700, "p": 50}], "foodGroups": ["Meals"],
                "program": {"days": {"a": {"t": "Pull <b>day</b>", "ex": [{"n": "Lat pulldown", "s": 3, "r": "8-12", "rest": 90}]}}, "order": ["a"], "sched": ["a"] * 7}}}
    for n in range(400):
        seed[f"days/{ago(n)}"] = {"date": ago(n), "weight": round(180 - n / 28 + (n % 3 - 1) * .4, 1), "food": [{"n": "Chicken bowl", "c": 700, "p": 50, "q": 3 if n else 1}, {"n": "Rice", "c": 300, "p": 6, "q": 2 if n else 1}]}
    seed[f"days/{ago(300)}"]["food"].append({"n": "Birthday <i>cake</i>", "c": 450, "p": 5, "q": 1})
    seed[f"workouts/{ago(40)}_a"] = session(40, "a", "Pull <b>day</b>", ex("Lat pulldown", 120, (10, 9, 8)), ex("Dips", "", (12, 0, 0)))
    seed[f"workouts/{ago(3)}_a"] = session(3, "a", "Pull <b>day</b>", ex("Lat pulldown", 125, (10, 9, 8)))
    page = await new_page(browser, errors, seed)
    await page.goto(URL); await idle(page, 300); await sign_in(page)

    await page.click("nav button[data-tab=progress]"); await idle(page, 200)
    if await page.locator("[data-act=psec][data-v=lifts]:not(.on)").count():
        await page.click("[data-act=psec][data-v=lifts]"); await idle(page, 200)
    card = page.locator(".card:has(.cal)")
    check(await page.locator(".card").last.locator(".cal").count() == 1 and await card.locator("button[data-v='1']").is_disabled(), "History is the last card on Lifts and stops at this month")
    months = (today.year * 12 + today.month) - (int(ago(40)[:4]) * 12 + int(ago(40)[5:7]))
    for _ in range(months):
        await page.click("button[data-act=hmonth][data-v='-1']")
    check(await card.locator("button[data-v='-1']").is_disabled(), "It goes back to the first month with a workout")
    await page.click(f"button[data-act=hday][data-d='{ago(40)}']")
    text = await card.inner_text()
    check("Pull <b>day</b>" in text and "120 × 10, 9, 8" in text and "BW × 12" in text and "4 sets" in text and "3,240 lbs" in text and "52 min" in text, "Tapping a day shows its lifts, sets, volume and time")
    await page.click("button[data-act=hopen]"); await idle(page, 200)
    check(await page.input_value("#wdate") == ago(40) and await page.locator("nav button[data-tab=workout].on").count() == 1, "Open goes to that workout")

    await page.click("nav button[data-tab=progress]"); await idle(page, 200)
    await page.click("[data-act=psec][data-v=body]"); await idle(page, 200)
    body = await page.inner_text("#app")
    check("You burn about 2,600 cal a day" in body and "Your target is 100 over" in body, "Bodyweight shows what you burn, measured from the log")
    dots = lambda: page.locator(".stage:has([data-act=wrange]) svg.chart .dot").count()
    short = await dots()
    await page.click("button[data-act=wrange][data-v='365']")
    year = await dots()
    await page.click("button[data-act=wrange]:last-child")
    check(80 <= short <= 95 and 360 <= year <= 366 and await dots() == 400, "The weight chart shows 3 months, a year, or everything")

    await page.click("nav button[data-tab=today]"); await page.click("button[data-act=foods]"); await idle(page, 200)
    await page.fill("#fsearch", "cake")
    check(await page.locator(".sheet .chips button:visible").count() == 1 and "Birthday <i>cake</i>" in await page.inner_text("#fhist"), "Search finds a food you logged once, 10 months ago")
    await page.click("#fhist button"); await idle(page, 300)
    check((await page.evaluate("__docs['days/' + today()]"))["food"][-1]["n"] == "Birthday <i>cake</i>", "One tap logs it")
    check(await page.input_value("#fsearch") == "cake" and await page.locator("#fhist button:visible").count() == 1, "The search stays while you add")
    await page.fill("#fsearch", "ramen")
    check(await page.is_visible("#fnone") and await page.input_value("#cn") == "ramen", "When nothing matches, the name is ready to add with its calories")
    await page.fill("#fsearch", "chick")
    check(not await page.is_visible("#fnone") and await page.input_value("#cn") == "", "Changing the search clears a name you didn't type")
    await page.click("button[data-act=sheetx]"); await idle(page, 300)
    await page.click("button[data-act=foods]"); await idle(page, 200)
    check(await page.input_value("#fsearch") == "", "Add foods opens with an empty search")
    await page.click("button[data-act=sheetx]"); await idle(page, 300)

    # Keyboard and screen readers.
    at = lambda: page.evaluate("(a => a.dataset.act || a.className || a.tagName)(document.activeElement)")
    await page.focus("button[data-act=foods]"); await page.keyboard.press("Enter"); await idle(page, 200)
    check(await at() == "sheet" and await page.evaluate("$('#nav').inert && $('header').inert"), "A sheet takes the focus and closes off what's behind it")
    await page.keyboard.press("Tab"); await page.keyboard.press("Escape"); await idle(page, 200)
    check(await page.locator(".sheet").count() == 0 and await at() == "foods" and not await page.evaluate("$('#nav').inert"), "Escape closes it and goes back to the button that opened it")
    await page.focus("button[data-act=foods]"); await page.evaluate("render()")
    check(await at() == "foods" and await page.get_attribute("#nav .on", "aria-current") == "page", "Redrawing the screen keeps your place, and the tab bar says which tab is open")

    await page.click("#me"); await idle(page, 200)
    await page.evaluate("navigator.clipboard.writeText = async t => { window.__clip = t }")
    await page.click("button[data-act=copysum]"); await idle(page, 200)
    clip = await page.evaluate("window.__clip")
    check("Copied" in await page.inner_text("button[data-act=copysum]") and "Copied" not in await page.inner_text("button[data-act=copy]"), "Copy a summary confirms on its own button")
    check(all(x in clip for x in ("Goal: Build muscle", "Targets: 2700 cal and 150 g", "man, 30, 5'10\"", "I burn about 2600 cal", "Lat pulldown 3 × 8-12", "Lat pulldown: last", "125 × 10, 9, 8"))
          and not any(x in clip for x in ("undefined", "NaN", "null")), "The summary has the goal, targets, program, weeks and lifts")
    await page.context.close()


async def the_look(browser, errors):
    """The design rules that can be measured: contrast, small phones, charts you can read by touch, and motion."""
    today = datetime.date.today()
    ago = lambda n: (today - datetime.timedelta(days=n)).isoformat()
    lift = lambda n, w=None: {"n": n, "s": 2, "r": "8-12", "rest": 90, **({"sets": [{"w": w, "r": 10, "d": True}] * 2} if w else {})}
    names = ["Incline Smith press", "Lat pulldown", "Leg press", "Cable lateral raise", "Cable crunch", "Standing calf raise machine", "Overhead cable triceps extension", "Cable hammer curl"]
    long = "Push (chest priority and a long name)"
    seed = {"settings/main": {"cal": 2700, "pro": 150, "goal": 190, "focus": ["chest"], "welcomed": True, "program": {
                "days": {"a": {"t": long, "ex": [lift(n) for n in names]}}, "order": ["a"], "sched": ["a"] * 7}}}
    for n in range(30):
        seed[f"days/{ago(n)}"] = {"date": ago(n), "weight": round(180 + n / 20, 1), "food": [{"n": "Extraordinarily long restaurant sandwich name", "c": 700, "p": 50, "q": 1}]}
    for n in (0, 3, 6):
        seed[f"workouts/{ago(n)}_a"] = {"date": ago(n), "prog": "a", "title": long, "done": bool(n), "updated": 1, "ex": [lift(x, 100 - n) if n else lift(x) | {"sets": [{"w": "", "r": "", "d": False}] * 2} for x in names]}
    page = await new_page(browser, errors, seed)
    await page.goto(URL); await idle(page, 300); await sign_in(page)

    # Every text color on every surface it's used on, in both themes and on the forest stage.
    low = await page.evaluate("""(() => {
      const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true}), out = [];
      const lum = v => { c.fillStyle = v; c.fillRect(0, 0, 1, 1); const f = x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
        const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) };
      const el = document.body.appendChild(document.createElement('div')), root = document.documentElement, was = root.dataset.theme;
      for (const [theme, cls] of [['light', ''], ['dark', ''], ['light', 'night']]) {
        root.dataset.theme = theme; el.className = cls; const v = n => lum(getComputedStyle(el).getPropertyValue(n).trim());
        const pairs = [['--onfill', '--fill'], ...['--text', '--muted', '--good', '--warn', '--bad'].flatMap(t => ['--bg', '--card', '--field', '--chip'].map(s => [t, s]))];
        for (const [t, s] of pairs) {
          const [a, b] = [v(t), v(s)], r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (r < 4.5) out.push(`${theme} ${cls} ${t} on ${s} ${r.toFixed(2)}`) } }
      el.remove(); if (was === undefined) delete root.dataset.theme; else root.dataset.theme = was; return out })()""")
    check(not low, f"Text colors pass 4.5:1 on every surface, light and dark {' '.join(low)}".strip())

    # The smallest phone, with long names: nothing sticks out sideways, and each tab opens on its forest stage.
    await page.set_viewport_size({"width": 320, "height": 640})
    wide, stage = [], []
    for tab, extra in (("today", ""), ("workout", ""), ("progress", "S.psec='body'"), ("progress", "S.psec='lifts'"), ("progress", "S.psec='friends'"), ("plan", ""), ("plan", "S.openDay='a'"), ("account", ""), ("today", "S.sheet='foods'")):
        await page.evaluate(f"(() => {{ S.sheet = null; S.tab = '{tab}'; {extra}; render() }})()")
        if await page.evaluate("document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#app button, #app input, #app select, #app h2')].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) })"):
            wide.append(f"{tab} {extra}")
        if tab in ("today", "workout", "plan") and not extra:
            stage.append(await page.evaluate("getComputedStyle(document.querySelector('#app .stage')).backgroundColor === getComputedStyle(document.querySelector('header')).backgroundColor && document.querySelector('#app').firstElementChild.matches('.stage')"))
    check(not wide, f"Nothing runs off the side of a small phone, even with long names {wide or ''}".strip())
    check(stage == [True] * 3, "Today, Workout and Plan open on the forest stage")
    await page.set_viewport_size({"width": 390, "height": 844})

    # Charts: touching one shows the date and the value under the finger.
    await page.evaluate("S.sheet = null; S.tab = 'progress'; S.psec = 'body'; render()")
    chart = page.locator("svg.chart[data-tips]").first
    box = await chart.bounding_box()
    check(await chart.locator(".tip").count() == 0, "A chart starts without a tooltip")
    await page.mouse.move(box["x"] + box["width"] * .4, box["y"] + box["height"] / 2)
    first = await chart.locator(".tip").text_content()
    await page.mouse.move(box["x"] + box["width"] * .8, box["y"] + box["height"] / 2)
    check("18" in first and first != await chart.locator(".tip").text_content(), "Moving along the chart reads out each day's weight")

    # The large figure shows what's trained: legs on a leg day, the whole body on a mix, the torso otherwise.
    frames = await page.evaluate("""(() => { const day = (...n) => { const t = document.createElement('div'); t.innerHTML = stageFig(musLevels(n.map(x => ({n: x, s: 3}))).lv);
        const box = t.querySelector('svg').viewBox.baseVal; return [t.firstElementChild.classList[1], box.y > 60, t.querySelectorAll('.lit').length > 0] };
      return [day('Smith squat', 'Leg extension', 'Standing calf raise machine'), day('Seated leg curl'), day('Smith bench press', 'Lat pulldown'), day('Smith squat', 'Smith bench press', 'Lat pulldown', 'Seated leg curl')] })()""")
    check([f[0] for f in frames] == ["legs", "legs", "torso", "whole"] and [f[1] for f in frames] == [True, True, False, False] and all(f[2] for f in frames), f"A leg day shows the legs, not a blank back {frames}")

    # A rest day shows a body at rest, whatever was trained the day before.
    rest = await page.evaluate("""(() => { const t = document.createElement('div'); t.innerHTML = todayStage(today(), 'rest', true);
      return [t.querySelector('.stagefig').classList[1], t.querySelectorAll('.lit').length, t.querySelector('h2').textContent, t.textContent.includes('Walk or'), todayStage(addDays(today(), -3), 'rest', false).includes('tomorrow')] })()""")
    check(rest == ["whole", 0, "Rest day", True, False], f"A rest day has no muscles lit {rest}")

    # Today's numbers: big rings right under the session, and logging a food moves them in place.
    await page.evaluate("S.tab = 'today'; S.settings.presets = [{n: 'Eggs', c: 1350, p: 75, g: 'Meals'}]; delete S.days[today()]; render()")
    arcs = lambda: page.eval_on_selector_all("#hero .arc", "a => a.map(x => +(1 - parseFloat(x.style.strokeDashoffset) / parseFloat(x.getAttribute('stroke-dasharray'))).toFixed(2))")
    before = await arcs()
    check(await page.evaluate("$('#app').children[1].id === 'hero' && $('#hero .ring').getBoundingClientRect().width > 90"), "The rings come right after the session, at a size you notice")
    tile = page.locator(".foodcard .chips button", has_text="Eggs")
    plus = await tile.locator(".addon").is_visible()
    await tile.click(); await idle(page, 300)
    check(before == [0, 0, 0] and await arcs() == [.5, .5, 0], f"Logging a food fills the rings {before} {await arcs()}")
    check(plus and not await tile.locator(".addon").is_visible() and await tile.locator(".qn").inner_text() == "×1", "A food button has a plus, which becomes the count once it's logged")
    # Each food is one line that matches the log under it, however long its name is.
    row = await page.evaluate("""(() => { const box = e => e.getBoundingClientRect(), keep = S.settings.presets;
      S.settings.presets = [{n: 'Rolled oats (15g)', c: 57, p: 2.5, g: 'Meals'}, {n: 'Eggs (3)', c: 215, p: 19, g: 'Meals'}, {n: 'Protein bar with a very long name, Chocolate Chip Cookie Dough', c: 150, p: 28, g: 'Meals'}]; render();
      const bs = [...document.querySelectorAll('.foodcard .chips button')].slice(0, 3), plus = document.querySelector('#flog button[data-act] + button:last-child, #flog .icon:last-child');
      const out = {h: bs.map(b => Math.round(box(b).height)), text: bs.map(b => b.querySelector('.fn').textContent), right: [box(bs[0].querySelector('.addon')).right, box(plus).right], w: [box(bs[0].querySelector('.addon')).width, box(plus).width]};
      S.sheet = 'foods'; S.fq = 'g'; render(); filterFoods(); out.g = [...document.querySelectorAll('.sheet .fgroup:not(#fhist) .chips button')].filter(b => !b.hidden).map(b => b.dataset.n);
      S.sheet = null; S.fq = ''; S.settings.presets = keep; render(); return out })()""")
    check(len(set(row["h"])) == 1 and row["text"][:2] == ["Rolled oats 15g", "Eggs (3)"] and row["right"][0] == row["right"][1] and row["w"][0] == row["w"][1],
          f"Food buttons are one line each, and their plus lines up with the log's {row}")
    check(row["g"] and all("g" in n for n in row["g"]), f"Search looks at the names of foods, not at their numbers {row['g']}")
    await page.evaluate("S.settings.presets = undefined; S.tab = 'progress'; render()")

    # The muscle list is folded to what matters, with the rest one tap away.
    await page.evaluate("S.psec = 'lifts'; render()")
    some = await page.locator(".mlist li").count()
    await page.click("button[data-act=musall]")
    check(0 < some < await page.locator(".mlist li").count(), "Sets per muscle shows the ones that matter, and all of them on request")

    # The rest timer's line runs out with the rest.
    await page.evaluate("startTimer(90)")
    left = lambda: page.evaluate("+document.querySelector('#timer').style.getPropertyValue('--left')")
    full = await left()
    await page.evaluate("TM.end = Date.now() + 30000"); await until(page, "+document.querySelector('#timer').style.getPropertyValue('--left') < .4", 1500)
    check(full > .95 and .25 < await left() < .4, "The line on the rest timer drains as the rest runs out")
    await page.evaluate("stopTimer()")

    # Motion: only when a tab opens, and none at all when the phone asks for less.
    await page.click("nav button[data-tab=today]")
    moving = await page.evaluate("document.getAnimations().length")
    await page.emulate_media(reduced_motion="reduce")
    await page.click("nav button[data-tab=plan]"); await page.click("nav button[data-tab=today]")
    check(moving > 0 and await page.evaluate("document.getAnimations().length") == 0, "Tabs fade in, and don't when the phone is set to reduce motion")
    await page.context.close()


async def coaching(browser, errors):
    """The way to the goal physique: missed workouts, what to fix first, tape goals, the road ahead, milestones."""
    today = datetime.date.today()
    ago = lambda n: (today - datetime.timedelta(days=n)).isoformat()
    dow = lambda n: ((today - datetime.timedelta(days=n)).weekday() + 1) % 7   # 0 = Sunday
    lifts = {"back": ["Lat pulldown", "Seated cable row"], "chest": ["Smith bench press", "Chest press machine"], "legs": ["Hack squat", "Leg curl"]}
    # Today is a rest day. Chest was yesterday and got missed, as it was in 3 of the last 4 weeks.
    sched = ["rest"] * 7
    sched[dow(4)], sched[dow(2)], sched[dow(1)] = "legs", "back", "chest"
    seed = {"settings/main": {"cal": 2750, "pro": 160, "goal": 175, "focus": ["chest"], "welcomed": True, "since": ago(70), "checkin": ago(dow(0)), "profile": {"goal": "bulk", "weight": 165}, "program": {
                "days": {k: {"t": k.capitalize(), "ex": [{"n": n, "s": 5, "r": "8-12", "rest": 120} for n in v]} for k, v in lifts.items()},
                "order": ["legs", "back", "chest"], "sched": sched}}}
    for n in range(1, 57):
        k = sched[dow(n)]
        seed[f"days/{ago(n)}"] = {"date": ago(n), "food": [{"n": "Food", "c": 2750, "p": 160, "q": 1}], "weight": round(168 - n * 0.05, 1)}
        if k != "rest" and not (k == "chest" and n < 28 and n != 15):
            seed[f"workouts/{ago(n)}_{k}"] = {"date": ago(n), "prog": k, "title": k.capitalize(), "done": True, "updated": n, "ex": [
                {"n": l, "s": 5, "r": "8-12", "rest": 120, "ti": i, "sets": [{"w": 100 if n > 28 else 105, "r": 10, "d": True}] * 5} for i, l in enumerate(lifts[k])]}
    seed[f"days/{ago(30)}"].update({"arm": 14.5, "shoulders": 46, "waist": 32}); seed[f"days/{ago(3)}"].update({"arm": 15, "shoulders": 46.5, "waist": 32.25})
    page = await new_page(browser, errors, seed)
    await page.goto(URL); await idle(page, 300); await sign_in(page)
    app = lambda: page.inner_text("#app")

    card = await page.inner_text("#behind")
    check("Make up Chest today?" in card and "sets for your focus muscles" in card, "A rest day after a missed workout offers to make it up")
    await page.click("button[data-act=makeup]"); await idle(page, 300)
    picked = await page.evaluate("wpFor(today())"), await page.locator("#behind").count(), "Chest" in await page.inner_text(".stage")
    await page.click("#toast button"); await idle(page, 300)
    check(picked == ("chest", 0, True) and await page.evaluate("wpFor(today())") == "rest", "Do it today puts that workout on Today, and Undo brings the rest day back")
    await page.evaluate("LS.del(lsKey('wp')); render()")
    await page.click("button[data-act=makeupx]"); await idle(page, 300)
    check(await page.locator("#behind").count() == 0 and (await settings(page))["skipSug"]["makeup"] == ago(0), "Rest today puts the offer away for the day")

    await page.click("nav button[data-tab=progress]"); await idle(page, 200)
    await page.click("button[data-act=psec][data-v=body]"); await idle(page, 200)
    body = await app()
    check("What to fix first" in body and "Get your workouts in. Chest got done 1 of 4 times." in body and "9 of 12" in body, "Progress names the one thing to fix first, with the numbers behind it")
    check("Goal physique" in body and "missed workouts" in body and "getting stronger" in body, "Each body part says how it's doing")
    await page.click("button[data-act=flowon]"); await idle(page, 300)
    on = (await settings(page)).get("flow")
    await page.click("#toast button"); await idle(page, 300)
    check(on == ago(0) and not (await settings(page)).get("flow"), "Carry missed workouts over turns on with one tap, and Undo turns it off")

    await page.click("button[data-act=tapeset]"); await idle(page, 200)
    filled = [await page.input_value(f"#tg_{f}") for f in ("chest", "shoulders", "arm", "waist")]
    check(filled == ["", "48", "15.5", "33.25"], "Tape goals start with a suggestion for what's been measured", filled)
    await page.fill("#tg_arm", "16"); await page.click("button[data-act=tapesave]"); await idle(page, 300)
    body = await app()
    check((await settings(page))["tape"] == {"shoulders": 48, "arm": 16, "waist": 33.25} and 'goal 16"' in body and 'under 33.25"' in body and "At your goals: 1.44" in body,
          "Saved tape goals show how far there is to go")
    await page.click("button[data-act=tapeall]"); await idle(page, 200)
    check(await page.locator("#goalcard table tr").count() == 3, "All measurements opens the list")

    await page.click("button[data-act=psec][data-v=lifts]"); await idle(page, 200)
    mile = await page.inner_text(".mile")
    check("Next milestone" in mile and "% there" in mile, "A lift shows its next milestone")
    summary = await page.evaluate("summaryText()")
    check("Workouts done of planned, last 4 weeks: " in summary and "Chest 1/4" in summary and "fix first: Get your workouts in" in summary and 'goal 16"' in summary,
          "The copied summary has the same picture")

    await page.click("nav button[data-tab=plan]"); await idle(page, 200)
    check(await page.locator(".road li").count() == 3 and "Lean bulk to 175 lbs" in await page.inner_text(".road") and "Chest got done 1 of the last 4 times" in await app(),
          "Plan shows the phases ahead and suggests carrying missed workouts over")
    await page.check("input[data-flow]"); await idle(page, 300)
    check((await settings(page)).get("flow") == ago(0) and "Next in line: Chest" in await app(), "The switch under the weekly split turns carry-over on and says what's next")
    await page.click("nav button[data-tab=workout]"); await idle(page, 200)
    check("(" not in await page.inner_text("#wprog"), "With carry-over on, sessions aren't tied to weekdays in the picker")
    await page.evaluate(f"S.workouts = Object.fromEntries(Object.entries(S.workouts).filter(([k]) => k < '{ago(1)}')); render()")
    check(await page.evaluate("lineOn(today()).slice(0, 4)") == ["chest", "legs", "back", "chest"], "The missed one is first in line, then the week carries on in order")

    # Reminders: the food check only shows once the database has it.
    await page.evaluate("Object.defineProperty(window, 'PushManager', {configurable: true, value: function () {}}); Object.defineProperty(window, 'Notification', {configurable: true, value: {permission: 'granted'}}); Object.defineProperty(navigator, 'serviceWorker', {configurable: true, value: {ready: new Promise(() => {})}}); CFG.vapidPublicKey = 'x'")
    row = {"morning": 8, "evening": 18, "notify_weigh": True, "notify_train": True, "notify_rest": True}
    shown = []
    for extra in ({}, {"night": 20, "notify_food": True}):
        shown.append(await page.evaluate("r => { S.push = Object.assign({on: true, endpoint: 'https://push.example.com/abcdefghij'}, pushPick(r)); S.tab = 'account'; render(); return document.querySelectorAll('input[data-pushn=notify_food]').length + ',' + document.querySelectorAll('select[data-push=night]').length }", {**row, **extra}))
    check(shown == ["0,0", "1,1"], "The food check has its own switch and time, and stays hidden until the server has it", shown)
    await page.context.close()


async def main():
    errors, failed = [], []

    async def run(part):
        try:
            await part(browser, errors)
        except AssertionError:
            failed.append(part.__name__)
        except Exception as e:
            check_name = f"{part.__name__} ran to the end"
            RESULTS.append((False, check_name)); print(f"FAIL  {check_name}: {str(e)[:500]}"); failed.append(part.__name__)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        # Each part has its own browser profile, so they run at the same time. Name parts on the command line to run just those.
        parts = [new_person, older_account, with_history, ordinary_days, looking_back, coaching, the_look]
        await asyncio.gather(*(run(part) for part in parts if not sys.argv[1:] or part.__name__ in sys.argv[1:]))
        await browser.close()
    write_summary(errors)
    if errors:
        print("Page errors:", *errors, sep="\n  ")
    if errors or failed:
        sys.exit(1)
    print("Smoke test passed")


asyncio.run(main())
