-- Read-only precheck for SQL110, the project you are on.
-- Expected on both (28 Nov 2026): sql105 true, create_notification true, team_status_type true,
-- trigger false.
-- No backslash or asterisk, so it survives copy and paste from chat.
select to_regprocedure('public.reject_payment_safely(uuid,text)') is not null as sql105,
       to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is not null as create_notification,
       pg_get_constraintdef((select oid from pg_constraint where conname = 'notifications_notification_type_check')) like '%team_status%' as team_status_type,
       exists (select 1 from pg_trigger where tgrelid = 'public.payments'::regclass and tgname = 'payment_rejected_notify') as trigger;
