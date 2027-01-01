-- Rollback of SQL137, as postgres, on the project it was applied to. The column takes a weight again.
-- The weights that were deleted do NOT come back.

begin;
set local lock_timeout = '5s';
alter table public.athlete_profiles drop constraint if exists athlete_profiles_weight_not_kept;
comment on column public.athlete_profiles.weight_kg is null;
commit;
