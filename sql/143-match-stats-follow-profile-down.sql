-- Rollback of SQL143, as postgres, on the project it was applied to. It brings back the rules from before on four tables; use it
-- only when a page is broken, and go forward again soon. The old player_rank_history, which no page reads, keeps the new rule.
-- The team page reads player_ratings again once team_match_athletes is gone.

begin;
set local lock_timeout = '5s';

drop function if exists public.team_match_athletes(uuid);

drop policy if exists "player_ratings_select_public" on public.player_ratings;
create policy "player_ratings_select_public" on public.player_ratings for select to anon, authenticated using (true);

drop policy if exists "match_player_performances_select_signed_in" on public.match_player_performances;
drop policy if exists "match_player_performances_select_public" on public.match_player_performances;
create policy "match_player_performances_select_public" on public.match_player_performances for select to anon, authenticated using (true);

drop policy if exists "rating_events_select_public" on public.rating_events;
create policy "rating_events_select_public" on public.rating_events for select to anon, authenticated using (true);

drop policy if exists "data_provenance_subject_or_admin" on public.data_provenance;
drop policy if exists "data_provenance_public_accepted" on public.data_provenance;
create policy "data_provenance_public_accepted" on public.data_provenance for select to anon, authenticated
using (verification_level in ('coach_verified', 'performance_verified') and verified_at is not null);

commit;
