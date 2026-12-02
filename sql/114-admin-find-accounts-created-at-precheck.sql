-- Read-only precheck for SQL114, the project you are on.
-- Expected on both: find_fp 2fcada45 (SQL113), created_at_type timestamp without time zone.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_find_accounts(text,uuid,integer)')) as find_fp,
       (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'created_at') as created_at_type;
