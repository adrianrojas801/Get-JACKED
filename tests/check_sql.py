"""Fails if any migration doesn't parse, creates a table without RLS, grants to anon,
or has a security definer function that doesn't pin search_path and revoke execute from public and anon."""
import pathlib, re, sys
import pglast

ok = True
# Functions signed-out callers may run. Keep this list tiny: each one needs its own token check inside
# and a test in tests/check_db.py. log_steps, log_step_samples and log_sleep are called by an iOS Shortcut, which can't sign in.
ANON_OK = {"public.log_steps", "public.log_sleep", "public.log_step_samples"}
files = sorted(pathlib.Path("supabase/migrations").glob("*.sql"))
if not files:
    print("No migrations found"); sys.exit(1)
# A revoke can live in a later migration, since merged migrations are never edited.
ALL_SQL = "\n".join(f.read_text() for f in files)
for f in files:
    sql = f.read_text()
    if not re.match(r"^\d{14}_[a-z0-9_]+\.sql$", f.name):
        print(f"{f.name}: name must look like 20261113000000_short_name.sql"); ok = False
    try:
        n = len(pglast.parse_sql(sql))
    except Exception as e:  # pglast.parser.ParseError
        print(f"{f.name}: SQL parse error: {e}"); ok = False; continue
    for t in re.findall(r"create table (?:if not exists )?([\w.]+)", sql, re.I):
        name = t.split(".")[-1]
        if not re.search(rf"alter table (?:public\.)?{name} enable row level security", sql, re.I):
            print(f"{f.name}: table {t} is created without enabling RLS"); ok = False
    for m in re.finditer(r"create (?:or replace )?function ([\w.]+)\s*\(([^)]*)\)(.*?)\$\$", sql, re.I | re.S):
        fn, header = m.group(1), m.group(3)
        if re.search(r"security definer", header, re.I):
            if not re.search(r"set search_path", header, re.I):
                print(f"{f.name}: security definer function {fn} must pin search_path"); ok = False
            if not re.search(rf"revoke [^;]* on function {re.escape(fn)}\b[^;]*from[^;]*\bpublic\b[^;]*\banon\b", ALL_SQL, re.I):
                print(f"{f.name}: security definer function {fn} must revoke execute from public and anon"); ok = False
    for g in re.findall(r"grant [^;]* to [^;]*\banon\b", sql, re.I):
        if not any(re.match(rf"grant execute on function {re.escape(fn)}\s*\(", g, re.I) for fn in ANON_OK):
            print(f"{f.name}: grants to anon are not allowed"); ok = False
    print(f"{f.name}: {n} statements parsed")
sys.exit(0 if ok else 1)
