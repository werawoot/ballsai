-- 130-training-days-change-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL63 (training), SQL107 (my_profile_home) and SQL129's v1 file (training_due_today), which alone sends nothing.
-- If SQL129 is ever run again, run this file again after it: it holds the newer training_due_today.
-- Precheck: sql/130-training-days-change-precheck.sql. Postcheck: sql/130-training-days-change-postcheck.sql.
-- Rollback: sql/130-training-days-change-down.sql.
--
-- Why (owner, 27 Dec 2026; T76, ADR-017 decision 22): someone who chose the wrong weekdays had to stop the programme and
-- begin again from session 1. The database already lets them change `weekdays` (SQL63), but the app works out the whole
-- plan from the weekdays of today, so every past day would have moved and turned into a missed one.
-- What: two columns on the athlete's own row. `days_from`: the day the present weekdays began, null when they never
-- changed. `kept_dates`: the planned days before it, as they stood. The app reads them in lib/training/schedule.ts.
-- my_profile_home is SQL107's word for word but for these two columns. training_due_today follows the same plan.
-- The athlete writes only their own row (the policies of SQL63). Like the check-ins it is their own record: a wrong value
-- there shows on their pages and to their guardian, and under 11 in the guardian's reminder.
-- Safe to run twice.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.training_enrollments') is null or to_regprocedure('public.my_profile_home(text, text)') is null
     or to_regprocedure('public.athlete_weight_kg(uuid)') is null or to_regprocedure('public.training_due_today(uuid)') is null then
    raise exception 'SQL130 needs SQL63, SQL107 and SQL129 (v1)';
  end if;
end;
$$;

alter table public.training_enrollments add column if not exists days_from date;
alter table public.training_enrollments add column if not exists kept_dates date[] not null default '{}';
alter table public.training_enrollments drop constraint if exists training_enrollments_days_change_check;
alter table public.training_enrollments add constraint training_enrollments_days_change_check check (
  case when days_from is null then cardinality(kept_dates) = 0
  else days_from between start_date and start_date + 400 and cardinality(kept_dates) <= 56
    and array_position(kept_dates, null) is null
    and (cardinality(kept_dates) = 0 or (days_from > all (kept_dates) and start_date <= all (kept_dates))) end);

-- Only the weekdays, what they changed from, and the status; never whose or which programme (SQL63).
grant update (days_from, kept_dates) on public.training_enrollments to authenticated;

-- The planned days of an enrolment, as lib/training/schedule.ts works them out: 8 weeks of so many days (SQL129), and
-- after a change what was kept, then the new weekdays, never more in the week of the change than a week asks for.
create or replace function public.training_planned_dates(p_start date, p_weekdays smallint[], p_from date, p_kept date[])
returns setof date
language sql
immutable
set search_path = ''
as $$
  with fresh as (
    select b.d, b.d - (extract(isodow from b.d)::integer - 1) as monday,
           row_number() over (partition by b.d - (extract(isodow from b.d)::integer - 1) order by b.d) as nth
    from (select coalesce(p_from, p_start) + n as d from generate_series(0, 77) n) b
    where (extract(isodow from b.d)::integer - 1) = any (p_weekdays)
  ), mine as (
    select f.d from fresh f
    where p_from is null
       or f.nth <= cardinality(p_weekdays) - (select count(*) from unnest(p_kept) k where k between f.monday and f.monday + 6)
    order by f.d limit greatest(0, 8 * cardinality(p_weekdays) - cardinality(p_kept))
  )
  select m.d from mine m union all select k from unnest(p_kept) k
$$;

-- As SQL129, by the plan above: a planned day, nothing trained yet, and a week somewhere still short of its sessions.
create or replace function public.training_due_today(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.training_checkins c where c.athlete_id = p_athlete_id and c.session_date = public.training_today())
  and exists (
    select 1 from public.training_enrollments e
    where e.athlete_id = p_athlete_id and e.status = 'active'
      and (extract(isodow from public.training_today())::integer - 1) = any (e.weekdays)
      and public.training_today() between coalesce(e.days_from, e.start_date) and coalesce(e.days_from, e.start_date) + 77
      and exists (
        select 1 from (
          select p.d - (extract(isodow from p.d)::integer - 1) as monday, count(*) as planned, bool_or(p.d = public.training_today()) as today
          from public.training_planned_dates(e.start_date, e.weekdays, e.days_from, e.kept_dates) p(d) group by 1) w
        having bool_or(w.today) and bool_or(w.planned > (select count(*) from public.training_checkins c
          where c.enrollment_id = e.id and c.session_date between w.monday and w.monday + 6))))
$$;

create or replace function public.my_profile_home(p_sport text, p_season text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with active as (
    select e.id, e.program_id, e.weekdays, e.start_date, e.status, e.days_from, e.kept_dates
    from public.training_enrollments e
    where e.athlete_id = (select auth.uid()) and e.status = 'active'
    order by e.created_at desc
  )
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from (
      select pr.full_name, pr.role, pr.onboarding_persona from public.profiles pr
      where pr.id = (select auth.uid())) p),
    -- The public columns of lib/athlete-private.ts PUBLIC_PROFILE_COLUMNS, and the caller's own
    -- weight through athlete_weight_kg (sql/106: the caller may no longer read the column).
    'athlete', (select to_jsonb(a) from (
      select ap.user_id, ap.display_name, ap.sport, ap.position, ap.province, ap.height_cm, public.athlete_weight_kg(ap.user_id) as weight_kg,
             ap.current_team, ap.bio, ap.profile_image_url, ap.is_public, ap.verification_level,
             ap.verified_at, ap.created_at, ap.updated_at
      from public.athlete_profiles ap where ap.user_id = (select auth.uid())) a),
    'private', (select to_jsonb(x) from public.my_athlete_private() x limit 1),
    'rank', (select to_jsonb(r) from (
      select rk.id, rk.player_name, rk.position, rk.ovr, rk.pts from public.player_ranks rk
      where rk.player_id = (select auth.uid()) and rk.sport = p_sport and rk.season = p_season
      limit 1) r),
    'progress', (select to_jsonb(g) from (
      select pg.xp_total, pg.current_level from public.athlete_progress pg
      where pg.athlete_id = (select auth.uid())) g),
    'highlights', (select count(*) from public.athlete_highlights h where h.athlete_id = (select auth.uid())),
    'videos', (select count(*) from public.athlete_videos v where v.athlete_id = (select auth.uid())),
    'pending_guardian', (select count(*) from public.guardian_links gl
                         where gl.athlete_id = (select auth.uid()) and gl.status = 'pending'),
    'memberships', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public.my_team_memberships(5) m),
    'training', jsonb_build_object(
      'enrollments', (select coalesce(jsonb_agg(to_jsonb(ac)), '[]'::jsonb) from active ac),
      'checkins', (select coalesce(jsonb_agg(jsonb_build_object('enrollment_id', c.enrollment_id, 'session_date', c.session_date)), '[]'::jsonb)
                   from public.training_checkins c
                   where c.athlete_id = (select auth.uid()) and c.session_date >= (select min(ac.start_date) from active ac)))
  );
$$;

revoke all on function public.training_planned_dates(date, smallint[], date, date[]) from public, anon, authenticated;
revoke all on function public.training_due_today(uuid) from public, anon, authenticated;
revoke all on function public.my_profile_home(text, text) from public, anon;
grant execute on function public.my_profile_home(text, text) to authenticated;

commit;
