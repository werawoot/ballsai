-- 126-training-funnel-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL63 (training) and is_admin(). SQL120's index on profiles (created_at) keeps it fast.
-- Precheck: sql/126-training-funnel-precheck.sql. Postcheck: sql/126-training-funnel-postcheck.sql.
-- Rollback: sql/126-training-funnel-down.sql.
--
-- Why (owner, 23 Dec 2026): before real people try the app, the owner must see where they stop:
-- signed up, made an athlete profile, started a programme, saved a session, kept going.
-- One read-only function, counted from rows the app already keeps. Nothing new is collected, no
-- column or table is added, and the privacy notice stays true. It returns totals only, never a
-- name, an id or a row, and only to an admin.
--   signed_up  accounts created in the last p_days days (1 to 365)
--   athletes   of those, the ones with an athlete profile
--   started    of those, the ones who started a programme (a stopped one counts)
--   trained    of those, the ones with at least one session
--   trained_3  trained on 3 or more different days in the 14 days from their first session
--   returned   trained again 7 or more days after their first session
-- Nationwide: accounts come from the created_at index, sessions from
-- training_checkins_athlete_date_idx. It runs only when an admin opens the page.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.training_checkins') is null or to_regprocedure('public.is_admin()') is null then
    raise exception 'SQL126 needs SQL63 and is_admin()';
  end if;
end;
$$;

create or replace function public.admin_training_funnel(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(365, greatest(1, coalesce(p_days, 30)));
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_admin(), false) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  with cohort as (
    select p.id from public.profiles p where p.created_at >= now() - make_interval(days => v_days)
  ), days as (
    select distinct c.athlete_id, c.session_date
    from cohort join public.training_checkins c on c.athlete_id = cohort.id
  ), dated as (
    select d.athlete_id, d.session_date, min(d.session_date) over (partition by d.athlete_id) as first_day from days d
  ), people as (
    -- One pass per person: the days in their first 14, and whether any came 7 or more days later.
    select d.athlete_id,
           count(*) filter (where d.session_date < d.first_day + 14) as early_days,
           bool_or(d.session_date >= d.first_day + 7) as returned
    from dated d group by d.athlete_id
  )
  select jsonb_build_object(
    'days', v_days,
    'signed_up', (select count(*) from cohort),
    'athletes', (select count(*) from cohort join public.athlete_profiles a on a.user_id = cohort.id),
    'started', (select count(*) from cohort where exists (select 1 from public.training_enrollments e where e.athlete_id = cohort.id)),
    'trained', (select count(*) from people),
    'trained_3', (select count(*) from people p where p.early_days >= 3),
    'returned', (select count(*) from people p where p.returned)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.admin_training_funnel(integer) from public, anon;
grant execute on function public.admin_training_funnel(integer) to authenticated;
comment on function public.admin_training_funnel(integer) is 'SQL126: totals of how far new accounts get in training. Admin only; no names or ids.';

commit;
