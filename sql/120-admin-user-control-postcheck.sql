-- Read-only postcheck for SQL120, the project you are on.
-- Expected on both: fingerprints as below (the sandbox's), definers 10, callable_signed_out 0,
-- callable_users 7, target_callable_users false, tables_rls 2, guard_trigger 1, indexes 4,
-- type_has_account_notice true.
-- No backslash or asterisk, so it survives copy and paste from chat.
--   admin_account_controls 10775681, admin_control_target 12f71b75, admin_hide_athlete_profile f931c76c,
--   admin_list_accounts 3681b229, admin_make_organizer 34bfebee, admin_suspend_account 32133cbc,
--   admin_unhide_athlete_profile 228865b6, admin_unsuspend_account f3a827b8,
--   athlete_profiles_guard_admin_hidden cb28622e, profiles_guard_privileged_columns 5a37729a

select p.proname, left(md5(p.prosrc), 8) as fp, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as callable_signed_out,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as callable_users
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('admin_list_accounts', 'admin_account_controls', 'admin_control_target',
  'admin_suspend_account', 'admin_unsuspend_account', 'admin_hide_athlete_profile', 'admin_unhide_athlete_profile',
  'admin_make_organizer', 'athlete_profiles_guard_admin_hidden', 'profiles_guard_privileged_columns')
order by p.proname;

select (select count(1) from pg_class where oid in (to_regclass('public.athlete_profile_holds'), to_regclass('public.account_suspensions')) and relrowsecurity) as tables_rls,
       (select count(1) from pg_trigger where tgrelid = 'public.athlete_profiles'::regclass and tgname = 'athlete_profiles_guard_admin_hidden' and tgenabled = 'O') as guard_trigger,
       (select count(1) from pg_indexes where schemaname = 'public' and indexname in ('profiles_created_at_id_idx', 'profiles_role_created_at_id_idx', 'account_suspensions_suspended_by_idx', 'athlete_profile_holds_hidden_by_idx')) as indexes,
       (select pg_get_constraintdef(oid) like '%account_notice%' from pg_constraint where conname = 'notifications_notification_type_check' and convalidated) as type_has_account_notice;
