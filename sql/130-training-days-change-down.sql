-- Rollback of SQL130, as postgres, on the project it was applied to. LOSES what was planned before a change of weekdays:
-- for those athletes the app again works out every past day from the present weekdays. Check-ins are not touched. The app
-- stops offering the change by itself. my_profile_home goes back to SQL107's and training_due_today to SQL129's.

begin;
create or replace function public.my_profile_home(p_sport text, p_season text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with active as (
    select e.id, e.program_id, e.weekdays, e.start_date, e.status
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
create or replace function public.training_due_today(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.training_enrollments e
    cross join lateral (
      select count(*) as nth from generate_series(0, least(public.training_today() - e.start_date, 70)) n
      where (extract(isodow from e.start_date + n)::integer - 1) = any (e.weekdays)) t
    where e.athlete_id = p_athlete_id and e.status = 'active'
      and public.training_today() between e.start_date and e.start_date + 70
      and (extract(isodow from public.training_today())::integer - 1) = any (e.weekdays)
      and t.nth <= 8 * cardinality(e.weekdays)
      and (t.nth <= 7 * cardinality(e.weekdays) or exists (
        select 1 from (
          select date_trunc('week', p.d)::date as monday, count(*) as planned
          from (select e.start_date + n as d from generate_series(0, 70) n
                where (extract(isodow from e.start_date + n)::integer - 1) = any (e.weekdays)
                order by n limit 8 * cardinality(e.weekdays)) p
          group by 1) w
        where w.planned > (select count(*) from public.training_checkins c
          where c.enrollment_id = e.id and c.session_date between w.monday and w.monday + 6))))
  and not exists (
    select 1 from public.training_checkins c where c.athlete_id = p_athlete_id and c.session_date = public.training_today())
$$;
alter table public.training_enrollments drop constraint if exists training_enrollments_days_change_check;
alter table public.training_enrollments drop column if exists days_from;
alter table public.training_enrollments drop column if exists kept_dates;
drop function if exists public.training_planned_dates(date, smallint[], date, date[]);
commit;
