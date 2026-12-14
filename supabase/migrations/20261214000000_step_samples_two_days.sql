-- Steps for yesterday too. The Shortcut only runs when the person opens their trigger app, so steps taken after the
-- last run of a day were never sent (Dec 9: the app had 1,517, Health 1,999). The Shortcut now sends the last 2 days of
-- samples ("Start Date is in the last 2 days"), and log_step_samples() works out each day on its own: the first run in
-- the morning fills in the end of yesterday.
--
-- Same signature and checks as before (20261207000000_step_samples.sql). What changes:
--   * Samples are grouped by the day they start on, in the phone's own time zone (the date part of START).
--   * Each day is merged on its own (Watch first, then iPhone, then others, as before) and written to its own day log.
--   * Days outside the last week are skipped; if no day is left, it's an error as before.
--   * p_date is no longer needed (each sample carries its day). It's still accepted so older Shortcuts keep working.

create or replace function public.log_step_samples(p_token text, p_samples text, p_date date default null)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_user  uuid;
  a_s     timestamptz[];
  a_e     timestamptz[];
  a_v     numeric[];
  a_src   text[];
  a_day   date[];
  v_day   date;
  v_src   record;
  v_cover tstzmultirange;
  v_part  numeric;
  v_total numeric;
  v_out   text := '';
  v_n     int := 0;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'Unknown link' using errcode = '28000';
  end if;
  select user_id into v_user from public.step_tokens
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if v_user is null then
    raise exception 'Unknown link' using errcode = '28000';
  end if;
  if p_samples is null or char_length(p_samples) > 500000 then
    raise exception 'Send the step samples as text';
  end if;

  begin
    select coalesce(array_agg(s), '{}'), coalesce(array_agg(e), '{}'), coalesce(array_agg(v), '{}'),
           coalesce(array_agg(src), '{}'), coalesce(array_agg(d), '{}')
      into a_s, a_e, a_v, a_src, a_day
      from (
        select btrim(split_part(l, '|', 1))::timestamptz as s,
               btrim(split_part(l, '|', 2))::timestamptz as e,
               nullif(regexp_replace(split_part(l, '|', 3), '[^0-9.]', '', 'g'), '')::numeric as v,
               btrim(split_part(l, '|', 4)) as src,
               left(btrim(split_part(l, '|', 1)), 10)::date as d
          from regexp_split_to_table(p_samples, E'[\\r\\n]+') as l
         where btrim(l) <> ''
      ) x
     where v is not null and e >= s;
  exception when others then
    raise exception 'Couldn''t read the step samples. Each line should be START|END|VALUE|SOURCE.';
  end;

  -- Nothing to read (for example Health was locked): keep what's saved rather than writing 0.
  if cardinality(a_v) = 0 then
    return 'No steps found';
  end if;

  for v_day in select distinct d from unnest(a_day) as d order by d loop
    continue when v_day < current_date - 7 or v_day > current_date + 1;
    v_cover := '{}';
    v_total := 0;
    for v_src in
      select t.src,
             case when t.src ~* 'watch' then 0 when t.src ~* 'phone' then 1 else 2 end as prio,
             sum(t.v) as tot
        from unnest(a_s, a_e, a_v, a_src, a_day) as t(s, e, v, src, d)
       where t.d = v_day
       group by t.src
       order by prio, tot desc, t.src
    loop
      -- The uncovered share of each sample's time, times its steps. A zero-length sample counts unless it's inside.
      select coalesce(sum(
               case when t.e > t.s then
                      t.v * (select coalesce(sum(extract(epoch from upper(m) - lower(m))), 0)
                               from unnest(tstzmultirange(tstzrange(t.s, t.e)) - v_cover) as m)
                          / extract(epoch from t.e - t.s)
                    when v_cover @> t.s then 0
                    else t.v end), 0)
        into v_part
        from unnest(a_s, a_e, a_v, a_src, a_day) as t(s, e, v, src, d)
       where t.d = v_day and t.src = v_src.src;
      v_total := v_total + v_part;
      v_cover := v_cover + coalesce((select range_agg(tstzrange(t.s, t.e))
                                       from unnest(a_s, a_e, a_v, a_src, a_day) as t(s, e, v, src, d)
                                      where t.d = v_day and t.src = v_src.src and t.e > t.s), '{}');
    end loop;

    if v_total > 200000 then
      raise exception 'Steps must be between 0 and 200000';
    end if;

    insert into public.docs (user_id, coll, id, data, updated_at)
    values (v_user, 'days', v_day::text,
            jsonb_build_object('date', v_day::text, 'food', '[]'::jsonb, 'steps', round(v_total)::integer), now())
    on conflict (user_id, coll, id) do update
      set data = public.docs.data || jsonb_build_object('steps', round(v_total)::integer), updated_at = now();
    v_out := v_out || case when v_n > 0 then '; ' else '' end || round(v_total)::integer || ' steps on ' || v_day;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'The date must be within the last week';
  end if;
  update public.step_tokens set last_used = now() where user_id = v_user;
  return 'ok: ' || v_out;
end;
$$;
revoke all on function public.log_step_samples(text, text, date) from public, anon;
-- A deliberate exception for signed-out callers, like log_steps() and log_sleep() (ANON_OK in tests/check_sql.py).
grant execute on function public.log_step_samples(text, text, date) to anon, authenticated;
