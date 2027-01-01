-- Rollback of SQL135, as postgres, on the project it was applied to. Removes the column, its two triggers and
-- their functions, and puts back the read policy of SQL120, so a rank row no longer follows its profile. No
-- rank, result or profile is changed.

begin;
set local lock_timeout = '5s';
drop trigger if exists athlete_profiles_mark_ranks on public.athlete_profiles;
drop trigger if exists player_ranks_follow_profile on public.player_ranks;
drop function if exists public.athlete_profiles_mark_ranks();
drop function if exists public.player_ranks_follow_profile();
drop policy if exists "player_ranks_select_signed_in" on public.player_ranks;
drop policy if exists "player_ranks_select_public" on public.player_ranks;
create policy "player_ranks_select_public" on public.player_ranks for select to anon, authenticated
using (not hidden_by_admin or player_id = (select auth.uid()) or (select public.is_admin()));
alter table public.player_ranks drop column if exists profile_private;
commit;
