-- Read-only postcheck for SQL110, the project you are on.
-- Expected on both: trigger_enabled O, notify_definer true, notify_callable_by_users false,
-- notify_fp the same on Staging and Production.
-- No backslash or asterisk, so it survives copy and paste from chat.
select (select tgenabled::text from pg_trigger where tgrelid = 'public.payments'::regclass and tgname = 'payment_rejected_notify') as trigger_enabled,
       (select prosecdef from pg_proc where oid = to_regprocedure('public.notify_payment_rejected()')) as notify_definer,
       has_function_privilege('authenticated', 'public.notify_payment_rejected()', 'EXECUTE') or has_function_privilege('anon', 'public.notify_payment_rejected()', 'EXECUTE') as notify_callable_by_users,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.notify_payment_rejected()')) as notify_fp;
