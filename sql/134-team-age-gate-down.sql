-- Rollback of SQL134, as postgres, on the project it was applied to. Removes its two triggers and their
-- function; no data is touched. A child under 11 could then join a team alone again: only the page asks.

begin;
set local lock_timeout = '5s';
drop trigger if exists team_join_requests_age_gate on public.team_join_requests;
drop trigger if exists team_members_age_gate on public.team_members;
drop function if exists public.team_age_gate();
commit;
