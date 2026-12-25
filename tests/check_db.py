"""Runs every migration (twice, to prove they're re-runnable) on a throwaway local Postgres
with a small Supabase stand-in, then checks the access rules as different people.

Needs PostgreSQL 16+ binaries (preinstalled on GitHub's ubuntu-latest). Set PG_BIN to override.
"""
import glob, json, os, pathlib, shutil, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
BIN = os.environ.get("PG_BIN") or (sorted(glob.glob("/usr/lib/postgresql/*/bin")) or [""])[-1]
RESULTS = []
A, B, ADMIN = ("00000000-0000-0000-0000-00000000000" + c for c in "abc")


def tool(name):
    path = shutil.which(name, path=BIN) or shutil.which(name)
    if not path:
        sys.exit(f"Can't find {name}. Install PostgreSQL or set PG_BIN.")
    return path


def check(ok, name):
    RESULTS.append((bool(ok), name))
    print(("PASS  " if ok else "FAIL  ") + name)


def main():
    tmp = tempfile.mkdtemp(prefix="gjdb-")
    os.chmod(tmp, 0o777)
    data, sock = os.path.join(tmp, "data"), tmp
    as_pg = [] if os.geteuid() else ["runuser", "-u", "postgres", "--"]  # initdb refuses to run as root
    subprocess.run(as_pg + [tool("initdb"), "-D", data, "-U", "postgres", "-A", "trust"], check=True, capture_output=True)
    # -l sends the server's output to a file; otherwise the server holds our pipe open and this never returns.
    subprocess.run(as_pg + [tool("pg_ctl"), "-D", data, "-l", os.path.join(tmp, "server.log"),
                            "-o", f"-k {sock} -c listen_addresses=''", "-w", "start"],
                   check=True, capture_output=True, timeout=60)
    try:
        def psql(sql, user=None, ok=True):
            """Run SQL as the postgres superuser, or as `authenticated` with the given user id."""
            if user:
                sql = (f"begin; set local role authenticated; "
                       f"select set_config('request.jwt.claim.sub', '{user}', true); {sql}; commit;")
            r = subprocess.run([tool("psql"), "-h", sock, "-U", "postgres", "-d", "postgres", "-X", "-q", "-t", "-A",
                                "-v", "ON_ERROR_STOP=1", "-c", sql], capture_output=True, text=True)
            if ok and r.returncode:
                raise RuntimeError(r.stderr.strip())
            return r

        def val(sql, user=None):
            out = psql(sql, user).stdout.strip().splitlines()
            return out[-1] if out else ""

        def fails(sql, user):
            return psql(sql, user, ok=False).returncode != 0

        psql((ROOT / "tests/db/supabase_shim.sql").read_text())
        migrations = sorted((ROOT / "supabase/migrations").glob("*.sql"))
        for _ in range(2):
            for m in migrations:
                psql(m.read_text())
        check(True, f"All {len(migrations)} migrations run twice without errors")

        # Sign-ups: Supabase's auth service inserts users as supabase_auth_admin; the trigger makes profiles.
        for uid, email in [(A, "a@x.com"), (B, "b@x.com"), (ADMIN, "admin@x.com")]:
            psql(f"set role supabase_auth_admin; insert into auth.users (id, email) values ('{uid}', '{email}')")
        check(val("select count(*) from public.profiles") == "3", "New sign-ups still get a profile (trigger works)")
        psql(f"update public.profiles set is_admin = true where id = '{ADMIN}'")

        # Private logs stay private, even from the admin.
        psql("insert into public.docs (coll, id, data) values ('days', '2026-11-14', '{\"weight\":170}')", A)
        check(val("select count(*) from public.docs", ADMIN) == "0", "Admin can't read anyone else's logs")
        check(fails("select public.handle_new_user()", A), "Nobody can call the sign-up trigger function directly")

        # Sync: the app only asks for docs changed since the last one it saw, so the stamp must be the database's own.
        psql("insert into public.docs (coll, id, data, updated_at) values ('days', '2026-11-15', '{}', '2030-01-01')", A)
        check(val("select updated_at < now() + interval '1 minute' from public.docs where id = '2026-11-15'", A) == "t",
              "A phone with a wrong clock can't set a doc's change time")
        psql("update public.docs set updated_at = '2001-01-01' where id = '2026-11-15'", A)
        psql("select pg_sleep(0.01); select public.patch_doc('days', '2026-11-14', '{\"steps\": 9000}')", A)
        check(val("select string_agg(id, ',' order by updated_at) from public.docs", A) == "2026-11-15,2026-11-14"
              and val("select data ->> 'weight' || ':' || (data ->> 'steps') from public.docs where id = '2026-11-14'", A) == "170:9000",
              "Every change moves a doc's change time forward, and a merge keeps the other fields")
        check(val("select public.patch_doc('days', '2026-11-16', '{\"date\": \"2026-11-16\", \"weight\": 171}'); "
                  "select data ->> 'weight' from public.docs where id = '2026-11-16'", A) == "171",
              "A merge into a day that doesn't exist yet creates it")
        check(fails("select public.touch_docs()", A), "Nobody can call the change-time trigger directly")
        # Every policy that looks up the caller does it once per query. A bare auth.uid() is worked out again for each row.
        slow = val("select coalesce(string_agg(policyname, ', '), '') from pg_policies where schemaname = 'public' and "
                   "regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), 'SELECT (auth\\.uid|is_admin|public\\.is_admin)\\(\\)', '', 'g') ~ '(auth\\.uid|is_admin)\\(\\)'")
        check(slow == "", "Access rules look up the caller once per query" + (f" (not: {slow})" if slow else ""))

        # Intake requests.
        psql("insert into public.intake_requests (answers) values ('{\"routine\":\"bench 3x8\"}')", A)
        req = val(f"select id from public.intake_requests where user_id = '{A}'")
        check(len(req) == 36, "A person can send their intake answers")
        check(fails(f"insert into public.intake_requests (user_id, answers) values ('{B}', '{{}}')", A),
              "Nobody can file a request as someone else")
        check(fails("insert into public.intake_requests (answers, status, plan) values ('{}', 'sent', '{}')", A),
              "Nobody can set a plan or status when filing")
        check(fails(f"update public.intake_requests set answers = '{{}}' where id = '{req}'", A),
              "Requests can't be edited directly")
        check(val("select count(*) from public.intake_requests", B) == "0", "Other people can't see someone's request")
        check(val("select count(*) from public.intake_requests", ADMIN) == "1", "The admin sees requests")
        names = val("select string_agg(display_name, ',' order by display_name) from public.profiles", ADMIN)
        check(names == "a,admin,b", "The admin can see names to match requests to people")

        plan = '{"program":{"days":{"a":{"t":"Upper","ex":[]}},"order":["a"],"sched":["rest","a","rest","rest","rest","rest","rest"]}}'
        check(fails(f"select public.send_intake_plan('{req}', '{plan}')", B), "Only the admin can send a program")
        check(fails(f"select public.send_intake_plan('{req}', '{{\"program\":{{}}}}')", ADMIN),
              "A program without days is rejected")
        psql(f"select public.send_intake_plan('{req}', '{plan}')", ADMIN)
        check(val(f"select status from public.intake_requests where id = '{req}'", A) == "sent",
              "The admin can send a program and the person sees it")
        psql(f"select public.mark_intake_applied('{req}')", B)
        check(val(f"select status from public.intake_requests where id = '{req}'", A) == "sent",
              "Other people can't mark someone's program as applied")
        psql(f"select public.mark_intake_applied('{req}')", A)
        check(val(f"select status from public.intake_requests where id = '{req}'", A) == "applied",
              "The person can mark their program as applied")
        check(psql("set role anon; select count(*) from public.intake_requests", ok=False).returncode != 0,
              "Signed-out visitors (anon) can't read requests")
        # The board: shared weekly totals.
        row = "(week, name, workouts, protein_days, steps, strength) values ('2026-11-08', 'a', 4, 5, 8200, 2.5)"
        psql(f"insert into public.board {row}", A)
        check(val("select name || ':' || workouts from public.board", B) == "a:4", "Everyone signed in can read the board")
        check(fails(f"insert into public.board (user_id, week, name) values ('{A}', '2026-11-01', 'fake')", B),
              "Nobody can post to the board as someone else")
        psql("update public.board set workouts = 14", B)
        psql("delete from public.board", B)
        check(val("select workouts from public.board", A) == "4", "Nobody can change or remove someone else's board row")
        check(fails("insert into public.board (week, name, workouts) values ('2026-11-01', 'a', 99)", A)
              and fails("insert into public.board (week, name, steps) values ('2026-11-01', 'a', 9999999)", A),
              "Board totals outside sensible ranges are rejected")
        psql("update public.board set workouts = 5, planned = 5, last_workout = '2026-11-12', last_title = 'Push'", A)
        check(val("select last_title || planned from public.board", B) == "Push5"
              and fails("update public.board set planned = 9", A) and fails(f"update public.board set last_title = '{'x' * 41}'", A),
              "The board carries the latest session's name and the planned count, within limits")
        psql("delete from public.board", A)
        check(val("select count(*) from public.board", B) == "0", "A person can update and remove their own board rows")
        check(psql("set role anon; select count(*) from public.board", ok=False).returncode != 0,
              "Signed-out visitors (anon) can't read the board")
        # Automatic steps: a personal link token that can only set a step count.
        tok = val("select public.new_steps_token()", A)
        check(len(tok) == 64 and val("select count(*) from public.step_tokens", B) == "0",
              "A person can make a steps link, and nobody else sees it exists")
        check(fails("select token_hash from public.step_tokens", A), "The stored token can't be read back")
        check(fails(f"insert into public.step_tokens (user_id, token_hash) values ('{B}', 'x')", B),
              "Tokens can only be made through the function")
        anon = lambda sql: psql(f"set role anon; {sql}", ok=False)
        psql("insert into public.docs (coll, id, data) values ('days', current_date::text, '{\"weight\":171}') "
             "on conflict (user_id, coll, id) do update set data = excluded.data", A)
        today = f"from public.docs where user_id = '{A}' and id = current_date::text"
        check(anon(f"select public.log_steps('{tok}', 9123)").returncode == 0 and val(f"select data ->> 'steps' {today}") == "9123",
              "The Shortcut (signed out, with the token) can set today's steps")
        check(val(f"select data ->> 'weight' {today}") == "171", "Setting steps keeps the rest of that day's log")
        check(anon(f"select public.log_steps('{tok}', 300, (current_date - 1))").returncode == 0
              and val(f"select data ->> 'steps' from public.docs where user_id = '{A}' and id = (current_date - 1)::text") == "300",
              "It can also fill in a day that has no log yet")
        check(anon("select public.log_steps('" + "0" * 64 + "', 5000)").returncode != 0, "A wrong token is rejected")
        check(anon(f"select public.log_steps('{tok}', -5)").returncode != 0
              and anon(f"select public.log_steps('{tok}', 5000, '2020-01-01')").returncode != 0,
              "Bad step counts and old dates are rejected")
        check(anon("select count(*) from public.docs").returncode != 0 and anon("select public.new_steps_token()").returncode != 0,
              "Signed-out callers still can't read logs or make tokens")
        tok2 = val("select public.new_steps_token()", A)
        check(anon(f"select public.log_steps('{tok}', 1)").returncode != 0 and anon(f"select public.log_steps('{tok2}', 7000)").returncode == 0,
              "Making a new link turns the old one off")
        # Automatic sleep: the same token, raw Health samples in, last night's hours out.
        D = val("select current_date")
        D1 = val("select current_date - 1"); D2 = val("select current_date - 2")
        night = "\n".join([
            f"{D2}T23:00:00-06:00|{D1}T07:00:00-06:00|Core",      # the night before: not counted
            f"{D1}T23:00:00-06:00|{D}T07:30:00-06:00|In Bed",     # time in bed: not counted
            f"{D1}T23:10:00-06:00|{D}T02:00:00-06:00|Core",       # 2:50
            f"{D1}T23:30:00-06:00|{D}T01:00:00-06:00|Asleep",     # overlaps the Core sample: counted once
            f"{D}T02:00:00-06:00|{D}T02:10:00-06:00|Awake",       # awake: not counted
            f"{D}T02:10:00-06:00|{D}T03:10:00-06:00|4",           # Deep as a HealthKit code: 1:00
            f"{D}T03:10:00-06:00|{D}T07:00:00-06:00|REM",         # 3:50
        ])
        q = lambda t: "'" + t.replace("'", "''") + "'"
        r = anon(f"select public.log_sleep('{tok2}', {q(night)})")
        check(r.returncode == 0 and val(f"select data ->> 'sleep' {today}") == "7.7" and val(f"select data ->> 'weight' {today}") == "171",
              "The Shortcut can send last night's sleep: in bed and awake time dropped, overlaps merged, the night before ignored")
        check(anon(f"select public.log_sleep('{tok}', {q(night)})").returncode != 0
              and anon("select public.log_sleep('" + "0" * 64 + "', " + q(night) + ")").returncode != 0,
              "Sleep needs the current token too")
        check(anon(f"select public.log_sleep('{tok2}', 'hello')").returncode != 0
              and anon(f"select public.log_sleep('{tok2}', {q('2020-01-01T23:00:00-06:00|2020-01-02T07:00:00-06:00|Core')})").returncode != 0,
              "Unreadable samples and old nights are rejected")
        awake_only = f"{D1}T23:00:00-06:00|{D}T07:00:00-06:00|In Bed\n{D}T03:00:00-06:00|{D}T03:10:00-06:00|Awake"
        r = anon(f"select public.log_sleep('{tok2}', {q(awake_only)})")
        check(r.returncode == 0 and "No sleep found" in r.stdout and val(f"select data ->> 'sleep' {today}") == "7.7",
              "With no asleep samples nothing is changed")
        # Steps from raw samples: Watch first, iPhone only where the Watch wasn't recording, other apps after that.
        T = lambda hm: f"{D}T{hm}:00-06:00"
        W, P, O = "Adrian’s Apple Watch", "Adrian’s iPhone", "Pedometer++"
        day = "\n".join([
            f"{T('08:00')}|{T('08:10')}|1000|{W}",
            f"{T('12:00')}|{T('12:30')}|3000|{W}",
            f"{T('08:00')}|{T('08:10')}|950|{P}",      # all inside Watch time: 0
            f"{T('12:15')}|{T('12:45')}|1,500|{P}",    # half inside Watch time: 750
            f"{T('18:00')}|{T('18:20')}|2000|{P}",     # Watch charging: 2000
            f"{T('18:05')}|{T('18:15')}|900|{O}",      # inside iPhone time: 0
            f"{T('20:00')}|{T('20:00')}|40|{O}",       # a zero-length sample nobody else covers: 40
            f"{T('12:10')}|{T('12:10')}|30|{P}",       # a zero-length sample inside Watch time: 0
        ])
        r = anon(f"select public.log_step_samples('{tok2}', {q(day)}, current_date)")
        check(r.returncode == 0 and "6790 steps" in r.stdout and val(f"select data ->> 'steps' {today}") == "6790"
              and val(f"select data ->> 'sleep' {today}") == "7.7",
              "Step samples are merged like the Health app: Watch first, iPhone only where the Watch wasn't recording, nothing counted twice")
        two = f"{T('09:00')}|{T('09:10')}|1000|Gizmo\n{T('09:00')}|{T('09:10')}|600|Band\n{T('10:00')}|{T('10:10')}|200|Band"
        r = anon(f"select public.log_step_samples('{tok2}', {q(two)})")
        check(r.returncode == 0 and val(f"select data ->> 'steps' {today}") == "1200",
              "With unnamed devices the bigger one goes first, and the date comes from the samples")
        check(anon(f"select public.log_step_samples('{tok}', {q(two)})").returncode != 0
              and anon("select public.log_step_samples('" + "0" * 64 + "', " + q(two) + ")").returncode != 0,
              "Step samples need the current token")
        check(anon(f"select public.log_step_samples('{tok2}', 'hello|there|5|x')").returncode != 0
              and anon(f"select public.log_step_samples('{tok2}', {q('2020-01-01T09:00:00-06:00|2020-01-01T09:10:00-06:00|500|Watch')})").returncode != 0,
              "Unreadable samples and old days are rejected")
        r = anon(f"select public.log_step_samples('{tok2}', '')")
        check(r.returncode == 0 and "No steps found" in r.stdout and val(f"select data ->> 'steps' {today}") == "1200",
              "An empty read (Health locked) keeps the saved steps instead of writing 0")
        # Two days at once: each day is merged on its own and written to its own log, so the morning run fills in yesterday.
        Y = lambda hm: f"{D1}T{hm}:00-06:00"
        both = "\n".join([
            f"{Y('21:00')}|{Y('21:20')}|1000|{W}",
            f"{Y('21:00')}|{Y('21:20')}|900|{P}",      # yesterday, inside Watch time: 0
            f"{Y('23:00')}|{Y('23:10')}|300|{P}",      # yesterday, Watch not recording: 300
            f"{T('07:00')}|{T('07:10')}|500|{W}",
        ])
        yday = f"from public.docs where user_id = '{A}' and id = (current_date - 1)::text"
        r = anon(f"select public.log_step_samples('{tok2}', {q(both)}, current_date)")
        check(r.returncode == 0 and val(f"select data ->> 'steps' {yday}") == "1300" and val(f"select data ->> 'steps' {today}") == "500"
              and "1300 steps on" in r.stdout and "500 steps on" in r.stdout,
              "Samples from yesterday and today each land on their own day, merged per day")
        psql("delete from public.step_tokens", A)
        check(anon(f"select public.log_steps('{tok2}', 1)").returncode != 0 and anon(f"select public.log_sleep('{tok2}', {q(night)})").returncode != 0
              and anon(f"select public.log_step_samples('{tok2}', {q(two)})").returncode != 0,
              "Turning automatic steps off kills the link, for sleep and step samples too")
        # Progress photos: a private bucket, one folder per person.
        obj = lambda owner, who: f"insert into storage.objects (bucket_id, name) values ('progress', '{owner}/2026-11-14_front_1.jpg')"
        psql(obj(A, A), A)
        check(val("select public::text || ':' || file_size_limit from storage.buckets where id = 'progress'") == "false:3145728",
              "The photo bucket is private and size-limited")
        check(val("select count(*) from storage.objects", A) == "1", "A person can add and see their own progress photos")
        check(val("select count(*) from storage.objects", B) == "0" and val("select count(*) from storage.objects", ADMIN) == "0",
              "Nobody else can see them, the admin included")
        check(fails(obj(A, B).replace("_1.jpg", "_2.jpg"), B), "Nobody can put a photo in someone else's folder")
        check(fails("insert into storage.objects (bucket_id, name) values ('progress', 'loose.jpg')", A), "Photos outside a personal folder are refused")
        psql("delete from storage.objects", B)
        check(val("select count(*) from storage.objects", A) == "1", "Nobody can delete someone else's photos")
        psql("delete from storage.objects", A)
        check(val("select count(*) from storage.objects") == "0", "A person can delete their own photos")
        check(psql("set role anon; select count(*) from storage.objects", ok=False).stdout.strip().endswith("0")
              and psql(f"set role anon; {obj(A, A)}", ok=False).returncode != 0, "Signed-out visitors can't see or add photos")
        # Photo estimates: a daily allowance per person.
        check(val("select public.use_ai('food', 2)::text || public.use_ai('food', 2)::text || public.use_ai('food', 2)::text", A) == "truetruefalse"
              and val("select n from public.ai_usage", A) == "2", "Photo estimates stop at the daily limit")
        check(val("select public.use_ai('food', 2)", B) == "t" and val("select count(*) from public.ai_usage", B) == "1",
              "Each person has their own allowance and sees only their own count")
        check(fails("update public.ai_usage set n = 0", A) and fails("insert into public.ai_usage (kind) values ('food')", A)
              and psql("set role anon; select public.use_ai('food', 5)", ok=False).returncode != 0,
              "The count can't be reset by hand, and signed-out callers can't use it")
        # Reminders: push subscriptions.
        sub = "(endpoint, p256dh, auth) values ('https://push.example.com/abcdefghij', 'k', 'a')"
        psql(f"insert into public.push_subs {sub}", A)
        check(val("select count(*) from public.push_subs", B) == "0" and val("select count(*) from public.push_subs", ADMIN) == "0",
              "Nobody else can see a person's reminder subscription")
        psql("update public.push_subs set morning = 3", B)
        check(val("select morning from public.push_subs", A) == "8" and fails("update public.push_subs set morning = 30", A),
              "Only the owner can change reminder times, and only to real hours")
        check(fails(f"insert into public.push_subs (user_id, endpoint, p256dh, auth) values ('{A}', 'https://push.example.com/zzzzzzzzzzzz', 'k', 'a')", B),
              "Nobody can subscribe a device as someone else")
        psql("update public.push_subs set rest_until = now() + interval '90 seconds'", A)
        psql("update public.push_subs set rest_until = null", B)
        check(val("select count(*) from public.push_subs where rest_until is not null", A) == "1"
              and val("select count(*) from public.push_subs where rest_until is not null", B) == "0",
              "Only the owner can set or clear a rest alert time")
        svc = lambda sql: psql(f"set role service_role; {sql}", ok=False)
        r = svc("select count(*) from public.push_subs")
        check(r.returncode == 0 and r.stdout.strip().endswith("1") and svc("update public.push_subs set rest_until = null").returncode == 0
              and svc("select count(*) from public.docs").returncode == 0,
              "The server functions can read and update push subscriptions and read docs")
        check(svc("insert into public.docs (user_id, coll, id, data) values ('" + A + "', 'days', '2026-01-01', '{}')").returncode != 0
              and svc("select count(*) from public.board").returncode != 0,
              "The server functions get nothing beyond that")
        check(val("select notify_weigh and notify_train and notify_rest from public.push_subs", A) == "t",
              "All notifications start on")
        psql("update public.push_subs set notify_rest = false", A)
        psql("update public.push_subs set notify_weigh = false", B)
        check(val("select notify_rest::text || notify_weigh::text from public.push_subs", A) == "falsetrue",
              "A person can switch off their own notifications and nobody else's")
        psql("delete from public.push_subs", A)
        check(val("select count(*) from public.push_subs") == "0", "A person can remove their own subscription")

        # Which session is next, with missed workouts carried over: the same cases the app is held to.
        cases = json.loads((ROOT / "tests/flow_cases.json").read_text())
        arr = lambda xs: "array[" + ",".join(f"'{x}'" for x in xs) + "]::text[]"
        got = val("select jsonb_agg(q order by i) from (values " + ",".join(
            f"({i}, public.next_in_line({arr(c['week'])}, {arr(c['done'])}, {c['start']}))" for i, c in enumerate(cases["line"])) + ") t (i, q)")
        bad = [c["name"] for c, q in zip(cases["line"], json.loads(got)) if q != c["q"][0]]
        check(not bad, f"Next in line: the database agrees with the app on {len(cases['line'])} cases" + "".join(f" [{b}]" for b in bad))

        def put(user, coll, id, doc):
            psql(f"insert into public.docs (user_id, coll, id, data) values ('{user}', '{coll}', '{id}', $j${json.dumps(doc)}$j$) "
                 "on conflict (user_id, coll, id) do update set data = excluded.data")

        def workout(date, prog, done=True):
            return {"date": date, "prog": prog, "ex": [{"n": "Lift", "sets": [{"w": 100, "r": "8" if done else "", "d": done}]}]}

        week = ["push", "pull", "legs", "upper", "arms"]
        program = {"days": {k: {"t": k.capitalize(), "ex": []} for k in week}, "order": week, "sched": cases["sched"]}
        clear = lambda: psql(f"delete from public.docs where user_id in ('{A}', '{B}')")
        bad = []
        for c in cases["day"]:
            clear()
            for d, k, *done in c["done"]:
                put(A, "workouts", f"{d}_{k}", workout(d, k, not done))
            st = {"program": program, **({"flow": c["flow"]} if c["flow"] else {})}
            if val(f"select public.planned_session('{A}', $j${json.dumps(st)}$j$, '{c['today']}')") != c["plan"]:
                bad.append(c["name"])
        check(not bad, f"Today's session: the database agrees with the app on {len(cases['day'])} cases" + "".join(f" [{b}]" for b in bad))

        # Reminders: who is due, and what it says. 2026-11-18 is a Wednesday; Chicago is 6 hours behind UTC.
        def device(user, n, tz="America/Chicago", cols="", vals=""):
            psql(f"insert into public.push_subs (endpoint, user_id, p256dh, auth, tz{cols}) values ('https://push.example.com/device-{n}', '{user}', 'k', 'a', '{tz}'{vals})")

        def due(local, day="2026-11-18"):
            """[device, title, body] of every nudge due at that hour in Chicago."""
            r = svc(f"select coalesce(jsonb_agg(jsonb_build_array(right(endpoint, 1), title, body)), '[]') from public.nudges_due(timestamp '{day} {local}:00' at time zone 'America/Chicago')")
            return json.loads(r.stdout.strip()) if r.returncode == 0 else r.stderr

        clear(); device(A, 1)
        put(A, "settings", "main", {"program": program, "cal": 2800, "pro": "160", "profile": {"goal": "bulk"}})
        check(due(8) == [["1", "Morning weigh-in", "Step on the scale before you eat and log it."]] and due(9) == [],
              "Weigh-in nudge: at the morning hour in the person's own time zone, and only then")
        put(A, "days", "2026-11-18", {"weight": "165.2"})
        check(due(8) == [], "No weigh-in nudge once today's weight is logged")
        put(A, "days", "2026-11-04", {"arm": 15})
        r = due(8)
        check(len(r) == 1 and r[0][1] == "Measurement day" and due(8, "2026-11-19")[0][1:] == ["Morning weigh-in", "Step on the scale before you eat and log it."],
              "Two weeks after the last tape measurement it says so, once that week")
        check("check-in is ready" in due(8, "2026-11-22")[0][2], "On Sunday the weigh-in nudge mentions last week's check-in")
        check(due(18) == [["1", "Legs today", "You haven’t logged it yet. Your targets are ready."]], "Workout nudge: names today's session")
        put(A, "workouts", "2026-11-18_legs", workout("2026-11-18", "legs", False))
        opened = due(18)
        put(A, "workouts", "2026-11-18_pull", workout("2026-11-18", "pull"))
        check(len(opened) == 1 and due(18) == [] and due(18, "2026-11-17") == [],
              "It still nudges when a workout was only opened, and never after any logged workout or on a rest day")
        psql(f"delete from public.docs where user_id = '{A}' and coll = 'workouts'")
        put(A, "settings", "main", {"program": program, "cal": 2800, "pro": "160", "profile": {"goal": "bulk"}, "flow": "2026-11-18"})
        put(A, "workouts", "2026-11-15_push", workout("2026-11-15", "push"))
        check(due(18)[0][1] == "Pull today", "With carry-over on, it names the missed session that's next in line")

        eat = lambda c, p, q=1: {"food": [{"n": "Food", "c": c, "p": p, "q": q}]}
        put(A, "days", "2026-11-18", eat(500, 20, 2))
        check(due(20) == [], "No food check for someone who doesn't usually log food")
        for d in ("2026-11-17", "2026-11-16", "2026-11-15", "2026-11-13"):
            put(A, "days", d, eat(2700, 150))
        check(due(20) == [["1", "Food check", "1,800 cal and 120 g protein to go today."]], "Food check on a bulk: the calories and protein left, with portions counted")
        put(A, "days", "2026-11-18", eat(2600, 145))
        check(due(20) == [], "No food check when the day is close to its targets")
        put(A, "days", "2026-11-18", {"weight": 165})
        check("No food logged yet today" in due(20)[0][2], "Food check asks for a rough entry when nothing is logged")
        put(A, "settings", "main", {"program": program, "cal": 2000, "pro": 170, "profile": {"goal": "cut"}})
        put(A, "days", "2026-11-18", eat(1200, 160))
        on_target = due(20)
        put(A, "days", "2026-11-18", eat(1900, 100))
        check(on_target == [] and due(20)[0][2] == "70 g protein to go today, with 100 cal left.", "On a cut it only speaks up about protein, never about eating more")
        psql("update public.push_subs set night = 18", A)
        r = due(18)
        check(len(r) == 1 and r[0][1] == "Legs today" and "70 g protein" in r[0][2] and due(20) == [], "Two nudges at the same hour arrive as one")
        psql("update public.push_subs set notify_food = false, notify_train = false, notify_weigh = false", A)
        check(due(18) == [] and due(8) == [], "Switched-off nudges are never sent")
        psql("update public.push_subs set notify_food = true, notify_train = true", A)
        device(B, 2, "Not/AZone"); device(B, 3); device(B, 4, "America/New_York")
        put(B, "settings", "main", {"program": {"days": "oops", "sched": 7}, "cal": "lots"})
        put(B, "days", "2026-11-18", {"food": "oops", "weight": {}})
        check([x[0] for x in due(18)] == ["1"] and [x[0] for x in due(8)] == ["3"] and [x[0] for x in due(7)] == ["4"],
              "A bad time zone or odd data on one device doesn't stop anyone else's reminders")
        check(fails("select * from public.nudges_due(now())", A) and fails(f"select public.planned_session('{A}', '{{}}', current_date)", B)
              and psql("set role anon; select * from public.nudges_due(now())", ok=False).returncode != 0
              and svc(f"select public.planned_session('{A}', '{{}}', current_date)").returncode != 0,
              "Only the server can ask who is due a reminder, and it only ever gets the message")
        check(fails("update public.push_subs set night = 24", A), "The food check time has to be a real hour")
    except Exception as e:  # a setup step failed
        check(False, f"Database test setup: {e}")
    finally:
        subprocess.run(as_pg + [tool("pg_ctl"), "-D", data, "-m", "immediate", "stop"], capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write("### Database rules\n\n" + "\n".join(f"- {'✅' if ok else '❌'} {n}" for ok, n in RESULTS) + "\n")
    sys.exit(0 if RESULTS and all(ok for ok, _ in RESULTS) else 1)


main()
