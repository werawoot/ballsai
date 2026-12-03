-- Read-only postcheck for SQL118, the project you are on.
-- Expected on both: review_definer true, review_callable_signed_out false, review_callable_users true,
-- review_fp 22246f0d, confirm_fp 83578af7, reject_fp 146b0d29 (the sandbox's), update_policies
-- "payments_update_organizer:false" (no admin in it).
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.admin_review_payment(uuid,text,text)')) as review_definer,
       has_function_privilege('anon', 'public.admin_review_payment(uuid,text,text)', 'EXECUTE') as review_callable_signed_out,
       has_function_privilege('authenticated', 'public.admin_review_payment(uuid,text,text)', 'EXECUTE') as review_callable_users,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_review_payment(uuid,text,text)')) as review_fp,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.confirm_payment_safely(uuid)')) as confirm_fp,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.reject_payment_safely(uuid,text)')) as reject_fp,
       (select string_agg(policyname || ':' || (qual like '%is_admin%')::text, ',') from pg_policies where schemaname = 'public' and tablename = 'payments' and cmd = 'UPDATE') as update_policies;
