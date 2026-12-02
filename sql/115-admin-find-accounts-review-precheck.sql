-- Read-only precheck for SQL115, the project you are on.
-- Expected on both: find_fp ba2530ce (SQL114), consent_column true, birth_date_column true.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_find_accounts(text,uuid,integer)')) as find_fp,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'athlete_profiles' and column_name = 'guardian_consent_at') as consent_column,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'athlete_profiles' and column_name = 'birth_date') as birth_date_column;
