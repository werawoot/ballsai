-- Sandbox only for SQL131, between 131-sandbox-base.sql and 131-sandbox-test.sql: what Staging (vorpnkedpscsqhnrssrl) had
-- otherwise than Production on 28 Dec 2026, on the same tables. NEVER run on Staging or Production.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
drop policy "Admin can manage ranks" on public.player_ranks;
drop policy "Users can view own profile" on public.profiles;
drop policy team_members_update_member_or_owner on public.team_members;
alter policy team_members_select_owner_or_member on public.team_members using (
  athlete_id = (select auth.uid()) or invited_by = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.teams t where t.id = team_members.team_id and t.created_by = (select auth.uid()))
  or exists (select 1 from public.teams t join public.tournaments tr on tr.id = t.tournament_id where t.id = team_members.team_id and tr.organizer_id = (select auth.uid())));
