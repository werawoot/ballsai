-- Read-only precheck for SQL118, the project you are on.
-- Expected on both: review_fn false, audit_fn true, confirm_fp 4fca6cbd and reject_fp 858545c0
-- (SQL105 as the sandbox has it; if a project differs, stop and compare before applying).
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regprocedure('public.admin_review_payment(uuid,text,text)') is not null as review_fn,
       to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is not null as audit_fn,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.confirm_payment_safely(uuid)')) as confirm_fp,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.reject_payment_safely(uuid,text)')) as reject_fp;
