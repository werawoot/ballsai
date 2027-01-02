-- 143-match-stats-follow-profile-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs the rating tables, SQL31 (data_provenance), SQL75 (is_team_staff) and SQL135. No row changes.
-- Precheck: sql/143-match-stats-follow-profile-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: SQL135 made a rank row follow the athlete's profile. What stands behind that row follows it now too, so there is one
-- rule for an athlete's numbers: everyone while the rank row is shown; otherwise the athlete, an accepted guardian and admins.
--   * player_ratings, rating_events and match_player_performances: whoever may read the rank row. The rule asks
--     player_ranks as the reader, so SQL135 stays the one place that decides, an admin's hide included. The account on the
--     rank row counts: when an admin takes a row off an account, its numbers leave that account with it;
--   * the staff of a team also read what was recorded in their own team's matches, the rating before and after each one
--     included, and nothing else of a closed profile.
--     team_match_athletes tells them which of their present members those records belong to: two ids, no number;
--   * data_provenance: an accepted record about a profile, for whoever may read that profile; about anything else, for
--     admins and the athlete it is about;
--   * player_rank_history, an old table on Production only, follows the rank row as well.
-- The score of a match (match_results) names no athlete and stays public. Recording and voiding a result go through functions
-- that do not ask these rules. It stops, changing nothing, when another policy decides who reads one of these tables or when
-- one of them has row security switched off. Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.data_provenance') is null or to_regprocedure('public.is_team_staff(uuid)') is null
     or to_regprocedure('public.can_view_verification_event_subject(text, uuid)') is null
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_signed_in') then
    raise exception 'SQL143 needs SQL31, SQL75 and SQL135';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
      and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')
      and policyname not in ('player_ratings_select_public', 'rating_events_select_public',
        'match_player_performances_select_public', 'match_player_performances_select_signed_in', 'data_provenance_public_accepted',
        'data_provenance_subject_or_admin', 'Anyone can read player_rank_history', 'player_rank_history_select_public')
  ) then
    raise exception 'SQL143: another policy decides who reads an athlete''s numbers';
  end if;
  if exists (
    select 1 from pg_class where relnamespace = 'public'::regnamespace and not relrowsecurity
      and relname in ('player_ranks', 'athlete_profiles', 'player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')
  ) then
    raise exception 'SQL143: row security is switched off on one of these tables';
  end if;
end;
$$;

drop policy if exists "player_ratings_select_public" on public.player_ratings;
create policy "player_ratings_select_public" on public.player_ratings for select to anon, authenticated
using (exists (select 1 from public.player_ranks r where r.id = player_ratings.player_rank_id));

-- A visitor may not call is_team_staff, so a signed-in reader has a policy of their own.
drop policy if exists "match_player_performances_select_public" on public.match_player_performances;
create policy "match_player_performances_select_public" on public.match_player_performances for select to anon
using (exists (select 1 from public.player_ranks r where r.id = match_player_performances.player_rank_id));

drop policy if exists "match_player_performances_select_signed_in" on public.match_player_performances;
create policy "match_player_performances_select_signed_in" on public.match_player_performances for select to authenticated
using (
  exists (select 1 from public.player_ranks r where r.id = match_player_performances.player_rank_id)
  or public.is_team_staff(team_id)
);

-- The coach's team page: whose records they are, when the rank row of a closed profile is not theirs to read.
create or replace function public.team_match_athletes(p_team_id uuid)
returns table (player_rank_id uuid, player_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct r.id, r.player_id
  from public.match_player_performances p
  join public.player_ranks r on r.id = p.player_rank_id
  join public.team_members m on m.team_id = p.team_id and m.athlete_id = r.player_id and m.status = 'accepted'
  where p.team_id = p_team_id and public.is_team_staff(p_team_id);
$$;
revoke all on function public.team_match_athletes(uuid) from public, anon;
grant execute on function public.team_match_athletes(uuid) to authenticated;

-- Match by match is read on the athlete's own pages and the public profile only.
drop policy if exists "rating_events_select_public" on public.rating_events;
create policy "rating_events_select_public" on public.rating_events for select to anon, authenticated
using (exists (
  select 1 from public.player_ratings rt join public.player_ranks r on r.id = rt.player_rank_id
  where rt.id = rating_events.player_rating_id
));

drop policy if exists "data_provenance_public_accepted" on public.data_provenance;
create policy "data_provenance_public_accepted" on public.data_provenance for select to anon, authenticated
using (
  verification_level in ('coach_verified', 'performance_verified') and verified_at is not null
  and subject_type = 'athlete_profile'
  and exists (select 1 from public.athlete_profiles p where p.user_id = data_provenance.subject_id)
);

drop policy if exists "data_provenance_subject_or_admin" on public.data_provenance;
create policy "data_provenance_subject_or_admin" on public.data_provenance for select to authenticated
using (
  verification_level in ('coach_verified', 'performance_verified') and verified_at is not null
  and ((select public.is_admin()) or public.can_view_verification_event_subject(subject_type, subject_id))
);

do $$
begin
  if to_regclass('public.player_rank_history') is not null then
    execute 'drop policy if exists "Anyone can read player_rank_history" on public.player_rank_history';
    execute 'drop policy if exists "player_rank_history_select_public" on public.player_rank_history';
    execute 'create policy "player_rank_history_select_public" on public.player_rank_history for select to anon, authenticated
      using (exists (select 1 from public.player_ranks r where r.id = player_rank_history.player_rank_id))';
  end if;
end;
$$;

commit;
