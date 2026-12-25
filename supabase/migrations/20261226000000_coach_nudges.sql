-- Smarter reminders. The database now works out who is due a nudge and what it says, and the send-reminders function
-- only sends it. That keeps every rule in one place that can be tested (tests/check_db.py), and the function no longer
-- reads anybody's docs.
--   Morning: weigh in, plus a word when tape measurements are due or a new week starts.
--   Evening: today's workout isn't logged. This follows carry-over (settings.flow), so it names the session the app shows.
--   Food check: new, with its own switch and time. What's left of today's protein and calories, for people who log food.

alter table public.push_subs add column if not exists notify_food boolean  not null default true;
alter table public.push_subs add column if not exists night       smallint not null default 20 check (night between 0 and 23);

-- A number out of a doc, whether it was saved as 8 or "8". Anything else is null.
create or replace function public.doc_num(p jsonb)
returns numeric
language sql immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) in ('number', 'string') and (p #>> '{}') ~ '^\s*-?\d{1,9}(\.\d{1,9})?\s*$'
              then (p #>> '{}')::numeric end
$$;
revoke all on function public.doc_num(jsonb) from public, anon, authenticated;

-- The session that's next: the first one missed, else the next one of the week. The same rules as lineUp() in
-- js/program.js. tests/flow_cases.json holds cases that both have to get right, so change them together.
--   p_week: one week of sessions. p_done: the ones trained since, oldest first. p_start: where the week stands before any.
create or replace function public.next_in_line(p_week text[], p_done text[], p_start int default 0)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  n    int := cardinality(p_week);
  two  text[] := p_week || p_week;  -- so "from here around to here" is one slice
  p    int;                         -- how many sessions of the week are behind the person
  owed text[] := '{}';
  k    text;
  d    int;                         -- turns until k would be up
  late boolean;
begin
  if coalesce(n, 0) = 0 then return null; end if;
  foreach k in array coalesce(p_done, '{}') loop
    continue when not (k = any (p_week));
    if p is null then
      p := array_position(p_week, k) % n;
      continue;
    end if;
    d := array_position(two[p + 1:], k) - 1;
    late := k = any (owed);
    owed := array_remove(owed, k);
    continue when case when late then d > 1 else d * 2 > n end;
    for i in 1..d loop
      if not (two[p + i] = any (owed)) then owed := owed || two[p + i]; end if;
    end loop;
    p := (p + d + 1) % n;
  end loop;
  return coalesce(owed[1], two[coalesce(p, p_start % n) + 1]);
end;
$$;
revoke all on function public.next_in_line(text[], text[], int) from public, anon, authenticated;

-- Whether a workout doc has at least one finished set.
create or replace function public.doc_trained(p jsonb)
returns boolean
language sql immutable
set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p -> 'ex') = 'array' then p -> 'ex' else '[]' end) e,
         jsonb_array_elements(case when jsonb_typeof(e -> 'sets') = 'array' then e -> 'sets' else '[]' end) s
    where s -> 'd' = 'true' and coalesce(public.doc_num(s -> 'r'), 0) <> 0)
$$;
revoke all on function public.doc_trained(jsonb) from public, anon, authenticated;

-- The session planned for a person today: a key into their program, or 'rest'. The same rules as schedOn() in js/program.js.
create or replace function public.planned_session(p_user uuid, p_settings jsonb, p_today date)
returns text
language plpgsql stable
set search_path = ''
as $$
declare
  days  jsonb := p_settings #> '{program,days}';
  sched jsonb := p_settings #> '{program,sched}';
  k     text;
  week  text[];
  at    int;
  flow  date;
begin
  if jsonb_typeof(days) is distinct from 'object' or jsonb_typeof(sched) is distinct from 'array' then return 'rest'; end if;
  k := sched ->> extract(dow from p_today)::int;
  if k is null or k = 'rest' or not days ? k then return 'rest'; end if;
  if coalesce(p_settings ->> 'flow', '') !~ '^\d{4}-\d\d-\d\d$' then return k; end if;
  flow := (p_settings ->> 'flow')::date;
  if p_today < flow then return k; end if;
  select array_agg(t.k order by t.n), count(*) filter (where t.n <= extract(dow from flow)) into week, at
  from jsonb_array_elements_text(sched) with ordinality t (k, n)
  where t.k <> 'rest' and days ? t.k;
  -- The line is counted from 2 weeks before carry-over was turned on (120 days at most) up to yesterday. With nothing
  -- done in that time it starts at the weekday it was turned on.
  return public.next_in_line(week, (
    select array_agg(d.data ->> 'prog' order by d.data ->> 'date', coalesce(public.doc_num(d.data -> 'updated'), 0))
    from public.docs d
    where d.user_id = p_user and d.coll = 'workouts'
      and d.data ->> 'date' >= to_char(greatest(flow - 14, p_today - 120), 'YYYY-MM-DD')
      and d.data ->> 'date' < to_char(p_today, 'YYYY-MM-DD')
      and d.data ->> 'prog' is not null
      and public.doc_trained(d.data)), at);
end;
$$;
revoke all on function public.planned_session(uuid, jsonb, date) from public, anon, authenticated;

-- Every device due a nudge at p_at, with the text to send. Only the send-reminders function (service_role) may call it.
-- It reads what it needs to decide (today's weight, workout and food, the last measurement, the schedule and targets)
-- and hands back nothing but the message.
create or replace function public.nudges_due(p_at timestamptz default now())
returns table (endpoint text, p256dh text, auth text, title text, body text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s     public.push_subs;
  td    date;
  hr    int;
  st    jsonb;   -- settings
  d     jsonb;   -- today's log
  k     text;
  heads text[];
  says  text[];
  gap   int;
  c     numeric;
  p     numeric;
  cal   numeric;  -- calories left
  pro   numeric;  -- protein left
  goal  text;
  food  text;
begin
  for s in select * from public.push_subs order by created_at loop
    -- One person's odd data or time zone must not stop everyone else's reminders.
    begin
      td := (p_at at time zone s.tz)::date;
      hr := extract(hour from p_at at time zone s.tz);
      heads := '{}'; says := '{}';
      continue when not ((s.notify_weigh and hr = s.morning) or (s.notify_train and hr = s.evening) or (s.notify_food and hr = s.night));

      select o.data into st from public.docs o where o.user_id = s.user_id and o.coll = 'settings' and o.id = 'main';
      st := coalesce(st, '{}');
      select o.data into d from public.docs o where o.user_id = s.user_id and o.coll = 'days' and o.id = to_char(td, 'YYYY-MM-DD');
      d := coalesce(d, '{}');

      if s.notify_weigh and hr = s.morning then
        if public.doc_num(d -> 'weight') is null then
          heads := heads || 'Morning weigh-in'::text;
          says := says || 'Step on the scale before you eat and log it.'::text;
        end if;
        -- Tape: every 2 weeks, then once a week until it's done. Only for people who have measured before.
        select td - max(o.id)::date into gap from public.docs o
        where o.user_id = s.user_id and o.coll = 'days' and o.id ~ '^\d{4}-\d\d-\d\d$' and o.id <= to_char(td, 'YYYY-MM-DD')
          and coalesce(public.doc_num(o.data -> 'chest'), public.doc_num(o.data -> 'shoulders'), public.doc_num(o.data -> 'arm'), public.doc_num(o.data -> 'waist')) is not null;
        if gap >= 14 and gap % 7 = 0 then
          heads := heads || 'Measurement day'::text;
          says := says || 'Tape measurements are due: chest, shoulders, arm and waist.'::text;
        end if;
        if extract(dow from td) = 0 and cardinality(says) > 0 and exists (
          select 1 from public.docs o where o.user_id = s.user_id and o.coll in ('days', 'workouts')
            and o.id >= to_char(td - 7, 'YYYY-MM-DD') and o.id < to_char(td, 'YYYY-MM-DD')) then
          says := says || 'Last week’s check-in is ready.'::text;
        end if;
      end if;

      if s.notify_train and hr = s.evening then
        k := public.planned_session(s.user_id, st, td);
        if k <> 'rest' and not exists (
          select 1 from public.docs o where o.user_id = s.user_id and o.coll = 'workouts'
            and o.id like to_char(td, 'YYYY-MM-DD') || '\_%' and public.doc_trained(o.data)) then
          heads := heads || (coalesce(nullif(left(st #>> array['program', 'days', k, 't'], 60), ''), 'Workout') || ' today');
          says := says || 'You haven’t logged it yet. Your targets are ready.'::text;
        end if;
      end if;

      -- Food: only for people who logged it on 4 or more of the last 7 days, and only when something is worth doing about it.
      if s.notify_food and hr = s.night and (
        select count(*) from public.docs o where o.user_id = s.user_id and o.coll = 'days'
          and o.id >= to_char(td - 7, 'YYYY-MM-DD') and o.id < to_char(td, 'YYYY-MM-DD')
          and jsonb_typeof(o.data -> 'food') = 'array' and o.data -> 'food' <> '[]') >= 4 then
        select sum(coalesce(public.doc_num(f -> 'c'), 0) * coalesce(nullif(public.doc_num(f -> 'q'), 0), 1)),
               sum(coalesce(public.doc_num(f -> 'p'), 0) * coalesce(nullif(public.doc_num(f -> 'q'), 0), 1))
          into c, p
        from jsonb_array_elements(case when jsonb_typeof(d -> 'food') = 'array' then d -> 'food' else '[]' end) f;
        cal := coalesce(nullif(public.doc_num(st -> 'cal'), 0), 2600) - coalesce(c, 0);
        pro := coalesce(nullif(public.doc_num(st -> 'pro'), 0), 160) - coalesce(p, 0);
        goal := coalesce(st #>> '{profile,goal}', 'bulk');
        food := null;
        if c is null then
          food := 'No food logged yet today. Add what you’ve had, even roughly.';
        elsif goal = 'bulk' and (cal >= 400 or pro >= 30) then
          food := concat_ws(' and ', case when cal >= 100 then to_char(round(cal, -1), 'FM999,999') || ' cal' end,
                                     case when pro >= 10 then round(pro) || ' g protein' end) || ' to go today.';
        elsif goal <> 'bulk' and pro >= 30 then
          food := round(pro) || ' g protein to go today' || case when cal >= 100 then ', with ' || to_char(round(cal, -1), 'FM999,999') || ' cal left.' else '. Pick something lean.' end;
        end if;
        if food is not null then
          heads := heads || 'Food check'::text;
          says := says || food;
        end if;
      end if;

      if cardinality(says) > 0 then
        endpoint := s.endpoint; p256dh := s.p256dh; auth := s.auth;
        title := heads[1]; body := array_to_string(says, ' ');
        return next;
      end if;
    exception when others then
      raise warning 'nudges_due skipped a device (%)', sqlstate;
    end;
  end loop;
end;
$$;
revoke all on function public.nudges_due(timestamptz) from public, anon, authenticated;
grant execute on function public.nudges_due(timestamptz) to service_role;
