-- Read-only precheck for SQL111, the project you are on.
-- Expected on both: table true, audit_fn true, close_fn false, update_policy true, open_requests
-- any number (Production 0 on 2 Dec 2026).
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regclass('public.account_deletion_requests') is not null as table,
       to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is not null as audit_fn,
       to_regprocedure('public.complete_account_deletion_request(bigint)') is not null as close_fn,
       exists (select 1 from pg_policy where polrelid = 'public.account_deletion_requests'::regclass and polname = 'deletion_requests_admin_update') as update_policy,
       (select count(1) from public.account_deletion_requests where completed_at is null) as open_requests;
