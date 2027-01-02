-- Read-only postcheck for SQL140, the project you are on.
-- Expected: triggers 2, definer true, app_can_call false, kinds 16, kinds_now 25052bdc, fingerprint 2e6e9e81; bells and
-- sessions as in the precheck.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from pg_trigger where tgrelid = 'public.team_events'::regclass and tgenabled = 'O'
          and tgname in ('team_events_notify_new', 'team_events_notify_cancelled')) as triggers,
       p.prosecdef and p.proconfig = array['search_path=""'] as definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE') as app_can_call,
       (select cardinality(regexp_split_to_array(pg_get_constraintdef(oid), '::text')) - 1 from pg_constraint
          where conname = 'notifications_notification_type_check' and conrelid = 'public.notifications'::regclass) as kinds,
       (select left(md5(pg_get_constraintdef(oid)), 8) from pg_constraint
          where conname = 'notifications_notification_type_check' and conrelid = 'public.notifications'::regclass) as kinds_now,
       left(md5(p.prosrc), 8) as fingerprint,
       (select count(1) from public.notifications) as bells,
       (select count(1) from public.team_events) as sessions
from pg_proc p where p.oid = to_regprocedure('public.notify_team_session()');
