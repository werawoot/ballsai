-- Read-only postcheck for SQL116, the project you are on.
-- Expected on both: counts_definer true, counts_callable_signed_out false, counts_callable_users true,
-- counts_fp the same on Staging and Production.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.admin_tournament_counts(uuid[])')) as counts_definer,
       has_function_privilege('anon', 'public.admin_tournament_counts(uuid[])', 'EXECUTE') as counts_callable_signed_out,
       has_function_privilege('authenticated', 'public.admin_tournament_counts(uuid[])', 'EXECUTE') as counts_callable_users,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_tournament_counts(uuid[])')) as counts_fp;
