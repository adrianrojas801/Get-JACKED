-- Steps without double counting. Wearing an Apple Watch, the iPhone and the Watch both count the same walking.
-- The Health app shows one merged total, but a Shortcut that adds up the raw step samples counts both devices.
--
-- log_step_samples() replaces that sum. The Shortcut sends today's raw step samples, one per line:
--   START|END|VALUE|SOURCE   (ISO 8601 times with the phone's time zone, the step count, the device or app name)
-- and the merge happens here, the way the Health app does it: sources are ranked (Apple Watch first, then iPhone,
-- then anything else, larger totals first within a rank). Each sample counts only for the part of its time that a
-- higher-ranked source didn't already record, in proportion to that time. So Watch steps always count, iPhone steps
-- count for the times the Watch wasn't recording (charging, left at home), and nothing is counted twice.
--
-- It checks the same personal token as log_steps() and log_sleep(), and can only set `steps` on one of the token
-- owner's recent day logs. log_steps() stays for Shortcuts that still send a single number.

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
  v_first text;
  v_src   record;
  v_cover tstzmultirange := '{}';
  v_part  numeric;
  v_total numeric := 0;
  v_day   date;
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
           coalesce(array_agg(src), '{}'), min(stxt)
      into a_s, a_e, a_v, a_src, v_first
      from (
        select btrim(split_part(l, '|', 1))::timestamptz as s,
               btrim(split_part(l, '|', 2))::timestamptz as e,
               nullif(regexp_replace(split_part(l, '|', 3), '[^0-9.]', '', 'g'), '')::numeric as v,
               btrim(split_part(l, '|', 4)) as src,
               btrim(split_part(l, '|', 1)) as stxt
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

  for v_src in
    select t.src,
           case when t.src ~* 'watch' then 0 when t.src ~* 'phone' then 1 else 2 end as prio,
           sum(t.v) as tot
      from unnest(a_s, a_e, a_v, a_src) as t(s, e, v, src)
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
      from unnest(a_s, a_e, a_v, a_src) as t(s, e, v, src)
     where t.src = v_src.src;
    v_total := v_total + v_part;
    v_cover := v_cover + coalesce((select range_agg(tstzrange(t.s, t.e))
                                     from unnest(a_s, a_e, a_v, a_src) as t(s, e, v, src)
                                    where t.src = v_src.src and t.e > t.s), '{}');
  end loop;

  if v_total > 200000 then
    raise exception 'Steps must be between 0 and 200000';
  end if;

  begin
    v_day := coalesce(p_date, left(v_first, 10)::date);
  exception when others then
    raise exception 'Couldn''t read the date';
  end;
  if v_day < current_date - 7 or v_day > current_date + 1 then
    raise exception 'The date must be within the last week';
  end if;

  insert into public.docs (user_id, coll, id, data, updated_at)
  values (v_user, 'days', v_day::text,
          jsonb_build_object('date', v_day::text, 'food', '[]'::jsonb, 'steps', round(v_total)::integer), now())
  on conflict (user_id, coll, id) do update
    set data = public.docs.data || jsonb_build_object('steps', round(v_total)::integer), updated_at = now();
  update public.step_tokens set last_used = now() where user_id = v_user;
  return 'ok: ' || round(v_total)::integer || ' steps on ' || v_day;
end;
$$;
revoke all on function public.log_step_samples(text, text, date) from public, anon;
-- A deliberate exception for signed-out callers, like log_steps() and log_sleep() (ANON_OK in tests/check_sql.py).
grant execute on function public.log_step_samples(text, text, date) to anon, authenticated;
