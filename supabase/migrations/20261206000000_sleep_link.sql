-- Automatic sleep: the same iPhone Shortcut as automatic steps also sends last night's Apple Watch sleep.
-- log_sleep() is the second function signed-out callers (anon) may run. It checks the same personal token
-- as log_steps() (step_tokens) and can only set the `sleep` number on one of the owner's recent day logs.
-- Nothing can be read through it.
--
-- The Shortcut sends raw Health samples, one per line: START|END|VALUE, with ISO 8601 times that carry the
-- phone's time zone (2026-12-06T07:12:00-06:00) and the sleep stage (Core, Deep, REM, Asleep, Awake, In Bed,
-- or HealthKit's codes 0–5). The math happens here, not in the Shortcut:
--   * In Bed and Awake samples are dropped (codes 0 and 2).
--   * Only the night that ended last counts: samples starting within 16 hours of the latest wake-up.
--   * Overlapping samples (the Watch and iPhone can both report) are merged, then the time is added up.
--   * The day is the wake-up date in the phone's own time zone, read from that latest end time.

create or replace function public.log_sleep(p_token text, p_samples text, p_date date default null)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_user    uuid;
  v_ranges  tstzrange[];
  v_end     timestamptz;
  v_endtxt  text;
  v_day     date;
  v_hours   numeric;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'Unknown link' using errcode = '28000';
  end if;
  select user_id into v_user from public.step_tokens
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if v_user is null then
    raise exception 'Unknown link' using errcode = '28000';
  end if;
  if p_samples is null or char_length(p_samples) > 100000 then
    raise exception 'Send the sleep samples as text';
  end if;

  begin
    select array_agg(tstzrange(s, e)), max(e), (array_agg(etxt order by e desc))[1]
      into v_ranges, v_end, v_endtxt
      from (
        select btrim(split_part(l, '|', 1))::timestamptz as s,
               btrim(split_part(l, '|', 2))::timestamptz as e,
               btrim(split_part(l, '|', 2)) as etxt,
               lower(btrim(split_part(l, '|', 3))) as v
          from regexp_split_to_table(p_samples, E'[\\r\\n]+') as l
         where btrim(l) <> ''
      ) x
     where v !~ '(awake|in ?bed)' and v not in ('0', '2') and e > s;
  exception when others then
    raise exception 'Couldn''t read the sleep samples. Each line should be START|END|VALUE.';
  end;

  if v_end is null then
    return 'No sleep found';
  end if;

  select coalesce(sum(extract(epoch from upper(m) - lower(m))), 0) / 3600
    into v_hours
    from unnest((select range_agg(r) from unnest(v_ranges) r
                  where lower(r) >= v_end - interval '16 hours')) as m;

  if v_hours > 20 then
    raise exception 'That is more than 20 hours of sleep';
  end if;
  v_hours := round(v_hours, 1);

  begin
    v_day := coalesce(p_date, left(v_endtxt, 10)::date);
  exception when others then
    raise exception 'Couldn''t read the wake-up date';
  end;
  if v_day < current_date - 7 or v_day > current_date + 1 then
    raise exception 'The date must be within the last week';
  end if;

  insert into public.docs (user_id, coll, id, data, updated_at)
  values (v_user, 'days', v_day::text,
          jsonb_build_object('date', v_day::text, 'food', '[]'::jsonb, 'sleep', v_hours), now())
  on conflict (user_id, coll, id) do update
    set data = public.docs.data || jsonb_build_object('sleep', v_hours), updated_at = now();
  update public.step_tokens set last_used = now() where user_id = v_user;
  return 'ok: ' || v_hours || ' h of sleep on ' || v_day;
end;
$$;
revoke all on function public.log_sleep(text, text, date) from public, anon;
-- The second deliberate exception for signed-out callers (see ANON_OK in tests/check_sql.py).
grant execute on function public.log_sleep(text, text, date) to anon, authenticated;
