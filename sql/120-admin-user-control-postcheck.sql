-- Read-only postcheck for SQL120, the project you are on.
-- Expected on both: fingerprints as below (the sandbox's), definers 11, callable_signed_out 0,
-- callable_users 7, tables_rls 2, guard_trigger 1, audit_trigger 1, indexes 4, type_has_account_notice
-- true (validated), rank_hidden_column true, rank_policy_hides true.
-- No backslash or asterisk, so it survives copy and paste from chat.
--   admin_account_controls 10775681, admin_control_target 12f71b75, admin_hide_athlete_profile c08f5848,
--   admin_list_accounts 1b88945c, admin_make_organizer 1c51509d, admin_suspend_account 32133cbc,
--   admin_unhide_athlete_profile 8fdd5294, admin_unsuspend_account f3a827b8,
--   athlete_profiles_guard_admin_hidden cb28622e, profiles_audit_role_change 71690e8e,
--   profiles_guard_privileged_columns 62bcf6e6

select p.proname, left(md5(p.prosrc), 8) as fp, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as callable_signed_out,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as callable_users
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('admin_list_accounts', 'admin_account_controls', 'admin_control_target',
  'admin_suspend_account', 'admin_unsuspend_account', 'admin_hide_athlete_profile', 'admin_unhide_athlete_profile',
  'admin_make_organizer', 'athlete_profiles_guard_admin_hidden', 'profiles_guard_privileged_columns', 'profiles_audit_role_change')
order by p.proname;

select (select count(1) from pg_class where oid in (to_regclass('public.athlete_profile_holds'), to_regclass('public.account_suspensions')) and relrowsecurity) as tables_rls,
       (select count(1) from pg_trigger where tgrelid = 'public.athlete_profiles'::regclass and tgname = 'athlete_profiles_guard_admin_hidden' and tgenabled = 'O') as guard_trigger,
       (select count(1) from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_audit_role_change' and tgenabled = 'O') as audit_trigger,
       (select count(1) from pg_indexes where schemaname = 'public' and indexname in ('profiles_created_at_id_idx', 'profiles_role_created_at_id_idx', 'account_suspensions_suspended_by_idx', 'athlete_profile_holds_hidden_by_idx')) as indexes,
       (select pg_get_constraintdef(oid) like '%account_notice%' from pg_constraint where conname = 'notifications_notification_type_check' and convalidated) as type_has_account_notice,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'player_ranks' and column_name = 'hidden_by_admin') as rank_hidden_column,
       (select qual like '%hidden_by_admin%' from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_public') as rank_policy_hides;
