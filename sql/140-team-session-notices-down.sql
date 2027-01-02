-- Rollback of SQL140, as postgres, on the project it was applied to. Sessions made or cancelled afterwards tell nobody, as
-- before. The bells already sent stay, so the two kinds stay allowed.

begin;
set local lock_timeout = '5s';

drop trigger if exists team_events_notify_new on public.team_events;
drop trigger if exists team_events_notify_cancelled on public.team_events;
drop function if exists public.notify_team_session();

commit;
