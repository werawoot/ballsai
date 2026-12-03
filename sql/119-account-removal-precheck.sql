-- Read-only precheck for SQL119, the project you are on.
-- Expected on both: close_fp fd330767 (SQL112), identities, sessions and refresh_tokens true,
-- users_email_nullable YES, postgres_can_delete_users and postgres_can_update_users true,
-- closed_with_account_left 0 (a request closed under SQL112 would show as locked afterwards).
-- If a project differs, stop and compare before applying.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_fp,
       to_regclass('auth.identities') is not null as identities,
       to_regclass('auth.sessions') is not null as sessions,
       to_regclass('auth.refresh_tokens') is not null as refresh_tokens,
       (select is_nullable from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email') as users_email_nullable,
       has_table_privilege('postgres', 'auth.users', 'DELETE') as postgres_can_delete_users,
       has_table_privilege('postgres', 'auth.users', 'UPDATE') as postgres_can_update_users,
       (select count(1) from public.account_deletion_requests where completed_at is not null) as closed_with_account_left;
