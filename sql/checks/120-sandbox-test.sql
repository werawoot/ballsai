-- Sandbox only for SQL120. NEVER run on Staging or Production: it deletes every row of profiles,
-- auth.users and notifications before and after. See sql/checks/120-sandbox-base.sql. Each check is true when the owner's
-- rules of 4 Dec 2026 hold: an admin lists every account a page at a time (audited); suspends one
-- until an admin lifts it (sign-in ends, nothing deleted); hides an athlete profile that its owner
-- cannot publish again until an admin unhides it (a new profile included); makes a user an
-- organizer; never acts on their own account, an admin, or a closed account, and always with a
-- reason; and no signed-in session makes an admin or removes the last one.
-- Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
-- Runs one statement; 'ok' or the error's message.
create or replace function pg_temp.try(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
create temp table result (check_name text, ok boolean);
create temp table seen (page int, id uuid, ord int);
grant all on result, seen to authenticated;
select pg_temp.as_user('');
\set ON_ERROR_STOP 1
do $$ begin
  if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if;
end $$;
do $$ begin
  if to_regclass('public.athlete_profile_holds') is not null then delete from public.athlete_profile_holds; end if;
  if to_regclass('public.account_suspensions') is not null then delete from public.account_suspensions; end if;
end $$;
delete from public.notifications; delete from public.organizer_requests; delete from public.admin_audit_logs;
delete from public.account_deletion_requests; delete from public.player_ranks; delete from public.athlete_profiles; delete from public.profiles;
delete from auth.refresh_tokens; delete from auth.sessions; delete from auth.identities; delete from auth.users;
\set ON_ERROR_STOP 0

-- a1, a2 admins; u1 an adult athlete, public; u2 a user with a pending organizer request; o1 an
-- organizer; x1 an account closed by a deletion request.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'a1@example.test'), ('00000000-0000-4000-8000-0000000000a2', 'a2@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'u1@example.test'), ('00000000-0000-4000-8000-0000000000c2', 'u2@example.test'),
  ('00000000-0000-4000-8000-0000000000e1', 'o1@example.test'), ('00000000-0000-4000-8000-0000000000d1', 'x1@example.test');
insert into public.profiles (id, role, full_name, email, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin One', 'a1@example.test', '2026-01-01 00:00'),
  ('00000000-0000-4000-8000-0000000000a2', 'admin', 'Admin Two', 'a2@example.test', '2026-02-01 00:00'),
  ('00000000-0000-4000-8000-0000000000c1', 'user', 'Kit', 'u1@example.test', '2026-03-01 00:00'),
  ('00000000-0000-4000-8000-0000000000c2', 'user', 'Nok', 'u2@example.test', '2026-04-01 00:00'),
  ('00000000-0000-4000-8000-0000000000e1', 'organizer', 'Org', 'o1@example.test', '2026-05-01 00:00'),
  ('00000000-0000-4000-8000-0000000000d1', 'user', null, null, '2026-06-01 00:00');
insert into public.athlete_profiles (user_id, display_name, is_public, birth_date) values
  ('00000000-0000-4000-8000-0000000000c1', 'Kit', true, '2000-01-01');
insert into public.organizer_requests (user_id, status) values ('00000000-0000-4000-8000-0000000000c2', 'pending');
insert into public.player_ranks (player_id, player_name, pts) values ('00000000-0000-4000-8000-0000000000c1', 'Kit', 100);
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000051e', '00000000-0000-4000-8000-0000000000c1');
insert into auth.refresh_tokens (user_id, session_id, token) values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000051e', 't');
insert into public.account_deletion_requests (user_id, email, completed_at) values ('00000000-0000-4000-8000-0000000000d1', null, now());

-- Not an admin --------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
insert into result values ('only_an_admin_lists_or_acts',
  pg_temp.try($q$select * from public.admin_list_accounts()$q$) <> 'ok'
  and pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000c2', 'spam spam')$q$) <> 'ok'
  and pg_temp.try($q$select public.admin_make_organizer('00000000-0000-4000-8000-0000000000c1', 'want it')$q$) <> 'ok');
insert into result values ('no_one_reads_suspensions_directly', pg_temp.try($q$select * from public.account_suspensions$q$) <> 'ok');
reset role;

-- Listing -------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into seen select 1, id, row_number() over () from public.admin_list_accounts(null, null, null, null, 2);
insert into seen select 2, l.id, row_number() over () from public.admin_list_accounts(null, null,
  (select p.created_at from public.admin_list_accounts(null, null, null, null, 2) p order by p.created_at limit 1),
  (select p.id from public.admin_list_accounts(null, null, null, null, 2) p order by p.created_at limit 1), 2) l;
insert into result select 'lists_newest_first_a_page_at_a_time',
  (select array_agg(id order by page, ord) from seen) = array[
    '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1',
    '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c1']::uuid[];
insert into result select 'lists_by_role', (select array_agg(id) from public.admin_list_accounts('organizer')) = array['00000000-0000-4000-8000-0000000000e1']::uuid[];
insert into result select 'lists_waiting_organizer_requests', (select array_agg(id) from public.admin_list_accounts(null, 'requested')) = array['00000000-0000-4000-8000-0000000000c2']::uuid[];
insert into result select 'list_refuses_a_half_cursor', pg_temp.try($q$select * from public.admin_list_accounts(null, null, now(), null)$q$) <> 'ok';
reset role;
select pg_temp.as_user('');
insert into result select 'every_list_is_audited_with_the_accounts_shown',
  exists (select 1 from public.admin_audit_logs l where l.action = 'account.list' and l.after_data -> 'account_ids' ? '00000000-0000-4000-8000-0000000000e1');

-- Suspending ----------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('needs_a_reason', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000c1', ' x ')$q$) like '%REASON_REQUIRED%');
insert into result values ('never_own_account', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000a1', 'testing self')$q$) like '%OWN_ACCOUNT%');
insert into result values ('never_an_admin', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000a2', 'testing admin')$q$) like '%ADMIN_TARGET%');
insert into result values ('never_a_closed_account', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000d1', 'testing closed')$q$) like '%ACCOUNT_CLOSED%');
insert into result values ('_suspend', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000c1', 'posted spam links')$q$) = 'ok');
insert into result values ('suspending_twice_is_refused', pg_temp.try($q$select public.admin_suspend_account('00000000-0000-4000-8000-0000000000c1', 'again please')$q$) like '%ALREADY_SUSPENDED%');
insert into result select 'lists_the_suspended', (select array_agg(id) from public.admin_list_accounts(null, 'suspended')) = array['00000000-0000-4000-8000-0000000000c1']::uuid[];
insert into result select 'controls_show_the_suspension',
  (select suspension_reason from public.admin_account_controls(array['00000000-0000-4000-8000-0000000000c1']::uuid[])) = 'posted spam links';
reset role;
select pg_temp.as_user('');
insert into result select 'suspension_ends_sign_in_and_keeps_data', (select ok from result where check_name = '_suspend')
  and (select banned_until from auth.users where id = '00000000-0000-4000-8000-0000000000c1') > now() + interval '100 years'
  and not exists (select 1 from auth.sessions where user_id = '00000000-0000-4000-8000-0000000000c1')
  and not exists (select 1 from auth.refresh_tokens where user_id = '00000000-0000-4000-8000-0000000000c1')
  and exists (select 1 from public.athlete_profiles where user_id = '00000000-0000-4000-8000-0000000000c1')
  and exists (select 1 from public.admin_audit_logs where action = 'account.suspended' and target_id = '00000000-0000-4000-8000-0000000000c1');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_unsuspend', pg_temp.try($q$select public.admin_unsuspend_account('00000000-0000-4000-8000-0000000000c1', 'appeal accepted')$q$) = 'ok');
insert into result values ('lifting_twice_is_refused', pg_temp.try($q$select public.admin_unsuspend_account('00000000-0000-4000-8000-0000000000c1', 'appeal again')$q$) like '%NOT_SUSPENDED%');
reset role;
select pg_temp.as_user('');
insert into result select 'lifting_lets_them_sign_in_and_tells_them', (select ok from result where check_name = '_unsuspend')
  and (select banned_until from auth.users where id = '00000000-0000-4000-8000-0000000000c1') is null
  and not exists (select 1 from public.account_suspensions where user_id = '00000000-0000-4000-8000-0000000000c1')
  and exists (select 1 from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c1' and notification_type = 'account_notice');

-- Hiding --------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_hide', pg_temp.try($q$select public.admin_hide_athlete_profile('00000000-0000-4000-8000-0000000000c1', 'photo not allowed')$q$) = 'ok');
insert into result values ('hiding_needs_an_athlete_profile', pg_temp.try($q$select public.admin_hide_athlete_profile('00000000-0000-4000-8000-0000000000c2', 'no profile here')$q$) like '%ATHLETE_NOT_FOUND%');
insert into result select 'lists_the_hidden', (select array_agg(id) from public.admin_list_accounts(null, 'hidden')) = array['00000000-0000-4000-8000-0000000000c1']::uuid[];
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
insert into result values ('owner_cannot_publish_while_hidden',
  pg_temp.try($q$update public.athlete_profiles set is_public = true where user_id = '00000000-0000-4000-8000-0000000000c1'$q$) like '%PROFILE_HIDDEN_BY_ADMIN%');
insert into result select 'owner_reads_why', (select reason from public.athlete_profile_holds) = 'photo not allowed';
insert into result select 'owner_still_sees_own_rank', exists (select 1 from public.player_ranks);
reset role;
set role anon;
insert into result select 'hidden_athlete_leaves_the_public_ranking', not exists (select 1 from public.player_ranks where player_name = 'Kit');
reset role;
select pg_temp.as_user('');
insert into result select 'hiding_makes_it_private_and_tells_them', (select ok from result where check_name = '_hide')
  and not (select is_public from public.athlete_profiles where user_id = '00000000-0000-4000-8000-0000000000c1')
  and (select count(*) from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c1' and notification_type = 'account_notice') = 2;
-- A new profile does not lift the hide (the row is deleted as postgres; the owner inserts it again).
delete from public.athlete_profiles where user_id = '00000000-0000-4000-8000-0000000000c1';
grant insert on public.athlete_profiles to authenticated;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
insert into result values ('a_new_profile_stays_hidden',
  pg_temp.try($q$insert into public.athlete_profiles (user_id, display_name, is_public, birth_date) values ('00000000-0000-4000-8000-0000000000c1', 'Kit', true, '2000-01-01')$q$) like '%PROFILE_HIDDEN_BY_ADMIN%');
select pg_temp.try($q$insert into public.athlete_profiles (user_id, display_name, is_public, birth_date) values ('00000000-0000-4000-8000-0000000000c1', 'Kit', false, '2000-01-01')$q$);
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_unhide', pg_temp.try($q$select public.admin_unhide_athlete_profile('00000000-0000-4000-8000-0000000000c1', 'photo replaced')$q$) = 'ok');
reset role;
select pg_temp.as_user('');
insert into result select 'unhiding_leaves_it_private', (select ok from result where check_name = '_unhide')
  and not (select is_public from public.athlete_profiles where user_id = '00000000-0000-4000-8000-0000000000c1')
  and not exists (select 1 from public.athlete_profile_holds);
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
set role anon;
insert into result select 'unhiding_returns_the_rank', exists (select 1 from public.player_ranks where player_name = 'Kit');
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
insert into result values ('then_the_owner_may_publish',
  pg_temp.try($q$update public.athlete_profiles set is_public = true where user_id = '00000000-0000-4000-8000-0000000000c1'$q$) = 'ok');
reset role;

-- Organizer -----------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_organizer', pg_temp.try($q$select public.admin_make_organizer('00000000-0000-4000-8000-0000000000c2', 'runs the school cup')$q$) = 'ok');
insert into result values ('only_a_user_is_made_organizer', pg_temp.try($q$select public.admin_make_organizer('00000000-0000-4000-8000-0000000000e1', 'already one')$q$) like '%NOT_A_USER%');
reset role;
select pg_temp.as_user('');
insert into result select 'made_organizer_answers_the_request', (select ok from result where check_name = '_organizer')
  and (select role from public.profiles where id = '00000000-0000-4000-8000-0000000000c2') = 'organizer'
  and (select status from public.organizer_requests where user_id = '00000000-0000-4000-8000-0000000000c2') = 'approved'
  and exists (select 1 from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c2' and notification_type = 'organizer_decision')
  and exists (select 1 from public.admin_audit_logs where action = 'account.made_organizer');

-- Admins --------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('no_page_makes_an_admin',
  pg_temp.try($q$update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-0000000000c1'$q$) like '%ADMIN_ROLE_SQL_ONLY%');
insert into result values ('no_page_removes_an_admin',
  pg_temp.try($q$update public.profiles set role = 'user' where id = '00000000-0000-4000-8000-0000000000a2'$q$) like '%ADMIN_ROLE_SQL_ONLY%');
insert into result values ('_direct_organizer', pg_temp.try($q$update public.profiles set role = 'organizer' where id = '00000000-0000-4000-8000-0000000000c1'$q$) = 'ok');
reset role;
select pg_temp.as_user('');
insert into result select 'every_role_change_is_audited', (select ok from result where check_name = '_direct_organizer')
  and (select count(1) from public.admin_audit_logs where action = 'profile.role_changed') = 2;
insert into result values ('the_sql_editor_still_makes_an_admin',
  pg_temp.try($q$update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-0000000000a2'$q$) = 'ok');

select check_name, ok from result where check_name not like '\_%' order by check_name;
select count(*) filter (where ok) || ' of ' || count(*) || ' true' as summary from result where check_name not like '\_%';

-- Leave nothing behind.
do $$ begin
  if to_regclass('public.athlete_profile_holds') is not null then delete from public.athlete_profile_holds; end if;
  if to_regclass('public.account_suspensions') is not null then delete from public.account_suspensions; end if;
end $$;
delete from public.notifications; delete from public.organizer_requests; delete from public.admin_audit_logs;
delete from public.account_deletion_requests; delete from public.player_ranks; delete from public.athlete_profiles; delete from public.profiles;
delete from auth.refresh_tokens; delete from auth.sessions; delete from auth.identities; delete from auth.users;
