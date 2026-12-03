-- Read-only postcheck for SQL119, the project you are on.
-- Expected on both: close_definer true, close_callable_signed_out false, close_callable_users true,
-- close_fp ca3001b4 (the sandbox's).
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_definer,
       has_function_privilege('anon', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_signed_out,
       has_function_privilege('authenticated', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_users,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_fp;
