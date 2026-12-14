-- Rollback of SQL123, as postgres, on the project it was applied to. Drops the two columns and
-- their checks; the recorded minutes and effort answers are lost. The app falls back to saving
-- drills_done only when the columns are missing (its behaviour before SQL123).

begin;
alter table public.training_checkins drop constraint if exists training_checkins_seconds_trained_check;
alter table public.training_checkins drop constraint if exists training_checkins_effort_check;
alter table public.training_checkins drop column if exists seconds_trained;
alter table public.training_checkins drop column if exists effort;
commit;
