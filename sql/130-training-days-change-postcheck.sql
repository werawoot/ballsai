-- Read-only postcheck for SQL130, the project you are on. Every ok true, then the fingerprint of the three functions.
-- No backslash or asterisk, so it survives copy and paste from chat.

select 'two_columns' as check_name, (count(1) = 2)::text as ok from information_schema.columns
  where table_schema = 'public' and table_name = 'training_enrollments' and column_name in ('days_from', 'kept_dates')
union all
select 'check_in_place', (count(1) = 1 and bool_and(convalidated))::text from pg_constraint
  where conrelid = 'public.training_enrollments'::regclass and conname = 'training_enrollments_days_change_check'
union all
select 'athlete_may_write_them', (has_column_privilege('authenticated', 'public.training_enrollments', 'days_from', 'UPDATE')
  and has_column_privilege('authenticated', 'public.training_enrollments', 'kept_dates', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.training_enrollments', 'athlete_id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.training_enrollments', 'start_date', 'UPDATE')
  and not has_column_privilege('anon', 'public.training_enrollments', 'days_from', 'UPDATE'))::text
union all
select 'plan_functions_closed', bool_and(not has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE'))::text
  from pg_proc where oid in (to_regprocedure('public.training_due_today(uuid)'), to_regprocedure('public.training_planned_dates(date, smallint[], date, date[])'))
union all
select 'home_for_signed_in_only', (has_function_privilege('authenticated', 'public.my_profile_home(text, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.my_profile_home(text, text)', 'EXECUTE'))::text
union all
select 'fingerprint', left(md5(string_agg(p.proname || p.prosrc, '' order by p.proname)), 8) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('training_planned_dates', 'training_due_today', 'my_profile_home');
