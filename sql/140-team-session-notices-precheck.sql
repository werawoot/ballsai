-- Read-only precheck for SQL140, the project you are on.
-- Before: needs_ok true, kinds_now f6c9a6aa, already_there false, other_triggers 0. Write bells and sessions down: applying
-- changes neither.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.team_events') is not null and to_regclass('public.guardian_links') is not null
        and to_regprocedure('public.lock_team_for_staff(uuid)') is not null) as needs_ok,
       (select left(md5(pg_get_constraintdef(oid)), 8) from pg_constraint
          where conname = 'notifications_notification_type_check' and conrelid = 'public.notifications'::regclass) as kinds_now,
       to_regprocedure('public.notify_team_session()') is not null as already_there,
       (select count(1) from pg_trigger where tgrelid = 'public.team_events'::regclass and not tgisinternal) as other_triggers,
       (select count(1) from public.notifications) as bells,
       (select count(1) from public.team_events) as sessions;
