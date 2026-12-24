-- Rollback of SQL128 (and of SQL127), as postgres, on the project it was applied to. Removes its triggers and
-- their function; no data is touched. A child under 11 could then start alone again: only the page asks.

begin;
set local lock_timeout = '5s';
drop trigger if exists training_enrollments_guardian_gate on public.training_enrollments;
drop trigger if exists training_checkins_guardian_gate on public.training_checkins;
drop trigger if exists athlete_training_goals_guardian_gate on public.athlete_training_goals;
drop trigger if exists run_logs_guardian_gate on public.run_logs;
drop trigger if exists run_goals_guardian_gate on public.run_goals;
-- Cascade takes the self-tests gate, the only other trigger on this function, where that table exists.
drop function if exists public.training_guardian_gate() cascade;
commit;
