-- 1) The database stamps every change to a doc itself. The app now asks only for docs changed since the last one it
--    saw, so updated_at has to come from one clock. Before this, a full write carried the phone's own time, and a phone
--    with a wrong clock could have hidden a change from your other devices.
create or replace function public.touch_docs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.touch_docs() from public, anon, authenticated;

drop trigger if exists docs_touch on public.docs;
create trigger docs_touch
  before insert or update on public.docs
  for each row execute function public.touch_docs();

-- 2) Same access rules, checked once per query instead of once per row: (select auth.uid()) is worked out one time.
--    Who can read or write what does not change. "alter policy" swaps the rule in place, so there is never a gap.
alter policy "profiles: read own, admin reads all" on public.profiles
  using (id = (select auth.uid()) or (select public.is_admin()));
alter policy "profiles: update own" on public.profiles
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter policy "docs: own rows only" on public.docs
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter policy "intake: read own, admin reads all" on public.intake_requests
  using (user_id = (select auth.uid()) or (select public.is_admin()));
alter policy "intake: insert own" on public.intake_requests
  with check (user_id = (select auth.uid()));

alter policy "board: add own rows" on public.board
  with check (user_id = (select auth.uid()));
alter policy "board: change own rows" on public.board
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "board: remove own rows" on public.board
  using (user_id = (select auth.uid()));

alter policy "step_tokens: see own" on public.step_tokens
  using (user_id = (select auth.uid()));
alter policy "step_tokens: remove own" on public.step_tokens
  using (user_id = (select auth.uid()));

alter policy "ai_usage: see own" on public.ai_usage
  using (user_id = (select auth.uid()));

alter policy "push_subs: see own" on public.push_subs
  using (user_id = (select auth.uid()));
alter policy "push_subs: add own" on public.push_subs
  with check (user_id = (select auth.uid()));
alter policy "push_subs: change own" on public.push_subs
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "push_subs: remove own" on public.push_subs
  using (user_id = (select auth.uid()));

-- 3) Supabase's dashboard adds this helper on some projects and leaves it callable by everyone. It only does anything as
--    an event trigger, so nobody needs to call it.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
