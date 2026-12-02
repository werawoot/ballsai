-- Read-only postcheck for SQL111, the project you are on.
-- Expected on both: close_definer true, close_callable_signed_out false, close_callable_users true,
-- update_policy false, select_policy true, close_fp the same on Staging and Production.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_definer,
       has_function_privilege('anon', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_signed_out,
       has_function_privilege('authenticated', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_users,
       exists (select 1 from pg_policy where polrelid = 'public.account_deletion_requests'::regclass and polname = 'deletion_requests_admin_update') as update_policy,
       exists (select 1 from pg_policy where polrelid = 'public.account_deletion_requests'::regclass and polname = 'deletion_requests_owner_or_admin_select') as select_policy,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_fp;
