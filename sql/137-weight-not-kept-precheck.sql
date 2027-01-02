-- Read-only precheck for SQL137, the project you are on.
-- Before: column_there true, already_there false. weights is how many athletes lose the weight they typed: write it down.
-- No backslash or asterisk, so it survives copy and paste from chat.

select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'athlete_profiles' and column_name = 'weight_kg') as column_there,
       exists (select 1 from pg_constraint where conrelid = 'public.athlete_profiles'::regclass and conname = 'athlete_profiles_weight_not_kept') as already_there,
       (select count(1) from public.athlete_profiles where weight_kg is not null) as weights,
       (select count(1) from public.athlete_profiles) as profiles;
