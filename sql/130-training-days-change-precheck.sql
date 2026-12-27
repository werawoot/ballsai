-- Read-only precheck for SQL130, the project you are on.
-- Before: needs_ok true, columns_ready false, home_fp the md5 of SQL107's my_profile_home (write it down: the rollback puts it back).
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.training_enrollments') is not null and to_regprocedure('public.my_profile_home(text, text)') is not null
        and to_regprocedure('public.athlete_weight_kg(uuid)') is not null and to_regprocedure('public.training_due_today(uuid)') is not null) as needs_ok,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_enrollments' and column_name = 'days_from') as columns_ready,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.my_profile_home(text, text)')) as home_fp,
       (select count(1) from public.training_enrollments where status = 'active') as active_enrollments;
