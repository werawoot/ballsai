-- Read-only postcheck for SQL115 (and SQL113, SQL114), the project you are on.
-- Expected on both: find_definer true, find_callable_signed_out false, find_callable_users true,
-- email_idx true, name_idx true, display_idx true, find_fp the same on Staging and Production.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.admin_find_accounts(text,uuid,integer)')) as find_definer,
       has_function_privilege('anon', 'public.admin_find_accounts(text,uuid,integer)', 'EXECUTE') as find_callable_signed_out,
       has_function_privilege('authenticated', 'public.admin_find_accounts(text,uuid,integer)', 'EXECUTE') as find_callable_users,
       to_regclass('public.profiles_email_lower_idx') is not null as email_idx,
       to_regclass('public.profiles_full_name_prefix_idx') is not null as name_idx,
       to_regclass('public.athlete_profiles_display_name_prefix_idx') is not null as display_idx,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_find_accounts(text,uuid,integer)')) as find_fp;
