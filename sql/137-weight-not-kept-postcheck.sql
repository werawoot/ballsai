-- Read-only postcheck for SQL137, the project you are on.
-- Expected: weights 0, takes_none true, profiles as the precheck counted.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from public.athlete_profiles where weight_kg is not null) as weights,
       exists (select 1 from pg_constraint where conrelid = 'public.athlete_profiles'::regclass and conname = 'athlete_profiles_weight_not_kept' and convalidated) as takes_none,
       (select count(1) from public.athlete_profiles) as profiles;
