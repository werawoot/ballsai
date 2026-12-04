-- Read-only precheck for SQL120, the project you are on. Run before SQL120.
-- Expected: prerequisites and ranks_table all true; holds_table and suspensions_table false (not applied yet);
-- unknown_notification_types 0 (otherwise the new type list would refuse old rows: stop and ask);
-- admins 1 or more; profiles_null_created_at 0 (the list orders by it).
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regprocedure('public.profiles_guard_privileged_columns()') is not null as sql77,
       to_regclass('public.organizer_requests') is not null as sql89,
       to_regclass('public.account_deletion_requests') is not null as sql111,
       to_regprocedure('public.admin_find_accounts(text,uuid,integer)') is not null as sql115,
       to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is not null as audit_ready,
       to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is not null as notify_ready,
       to_regclass('public.player_ranks') is not null as ranks_table,
       to_regclass('public.athlete_profile_holds') is not null as holds_table,
       to_regclass('public.account_suspensions') is not null as suspensions_table,
       (select count(1) from public.notifications where notification_type not in (
         'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
         'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
         'organizer_request', 'organizer_decision', 'tournament_closed', 'account_notice')) as unknown_notification_types,
       (select count(1) from public.profiles where role = 'admin') as admins,
       (select count(1) from public.profiles where created_at is null) as profiles_null_created_at;
