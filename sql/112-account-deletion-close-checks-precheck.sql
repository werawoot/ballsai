-- Read-only precheck for SQL112, the project you are on.
-- Expected on both: close_fp 1573cc0e (SQL111), run_tables true, phone_column true, closed_idx false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_fp,
       to_regclass('public.run_logs') is not null and to_regclass('public.run_goals') is not null as run_tables,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'phone') as phone_column,
       to_regclass('public.account_deletion_requests_closed_idx') is not null as closed_idx;
