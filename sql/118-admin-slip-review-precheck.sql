-- Read-only precheck for SQL118, the project you are on.
-- Expected on both: review_fn false, audit_fn true, notify_fn true, confirm_fp 4fca6cbd and
-- reject_fp 858545c0 (SQL105 as the sandbox has it), update_policies
-- "payments_update_organizer_admin:true" (sql/101, with is_admin). If a project differs, stop and
-- compare before applying: the rollback puts back SQL105's functions and sql/101's policy.
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regprocedure('public.admin_review_payment(uuid,text,text)') is not null as review_fn,
       to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is not null as audit_fn,
       to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is not null as notify_fn,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.confirm_payment_safely(uuid)')) as confirm_fp,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.reject_payment_safely(uuid,text)')) as reject_fp,
       (select string_agg(policyname || ':' || (qual like '%is_admin%')::text, ',') from pg_policies where schemaname = 'public' and tablename = 'payments' and cmd = 'UPDATE') as update_policies;
