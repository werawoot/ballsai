-- Sandbox only for SQL119 (see sql/checks/119-sandbox-base.sql). Fourteen checks, each true when the
-- owner's rule of 3 Dec 2026 holds (T68: "แอดมินปิดคำขอ = ลบทันที", "ปิดการเข้าระบบ + ลบชื่อ/อีเมล"):
-- closing a request removes the sign-in account at once; an account others' records still point to
-- (a tournament it ran, a member it invited) is not deleted but locked for good, with its name, email,
-- phone, sign-in identities and sessions gone and its role back to user; each outcome is audited
-- without the email; the old refusals stand and a refused call removes nothing.
-- Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table answer (who text, body jsonb);
grant all on result, answer to authenticated;
select pg_temp.as_user('');
alter table public.verification_events disable trigger verification_events_append_only; delete from public.verification_events; alter table public.verification_events enable trigger verification_events_append_only;
delete from public.venue_profiles; delete from public.sponsor_profiles; delete from public.coach_skill_assessments; delete from public.match_result_submissions; delete from public.notifications; delete from public.guardian_links; delete from public.team_announcement_recipients; delete from public.scout_shortlists; delete from public.organization_members; delete from public.team_staff; delete from public.coach_athlete_notes; delete from public.organizer_requests; delete from auth.mfa_factors; delete from auth.one_time_tokens;
delete from public.team_members; delete from public.tournaments; delete from storage.objects; delete from public.run_logs; delete from public.run_goals;
delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles;
delete from auth.refresh_tokens; delete from auth.sessions; delete from auth.identities; delete from auth.users;

-- a1 admin; c1 an athlete with nothing pointing at them; o1 ran a tournament; k1 invited a member;
-- d1 has not erased their data yet.
insert into auth.users (id, email, phone, encrypted_password, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@example.test', null, 'x', '{}'),
  ('00000000-0000-4000-8000-0000000000c1', 'kid@example.test', '0811111111', 'x', '{"name":"Kid"}'),
  ('00000000-0000-4000-8000-0000000000e1', 'org@example.test', '0822222222', 'x', '{"name":"Org"}'),
  ('00000000-0000-4000-8000-0000000000b1', 'coach@example.test', null, 'x', '{"name":"Coach"}'),
  ('00000000-0000-4000-8000-0000000000d1', 'late@example.test', null, 'x', '{}'),
  ('00000000-0000-4000-8000-0000000000f1', 'member@example.test', null, 'x', '{}'),
  ('00000000-0000-4000-8000-0000000000e2', 'venue@example.test', null, 'x', '{}'),
  ('00000000-0000-4000-8000-0000000000e3', 'assessor@example.test', null, 'x', '{}'),
  ('00000000-0000-4000-8000-0000000000e4', 'disputer@example.test', null, 'x', '{}');
update auth.users set email_change = 'new@example.test', recovery_token = 'r', raw_app_meta_data = '{"provider":"email"}' where id = '00000000-0000-4000-8000-0000000000e1';
insert into public.profiles (id, role, full_name, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin', 'admin@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'user', '', 'kid@example.test'),
  ('00000000-0000-4000-8000-0000000000e1', 'organizer', '', 'org@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'user', '', 'coach@example.test'),
  ('00000000-0000-4000-8000-0000000000d1', 'user', 'Still Here', 'late@example.test'),
  ('00000000-0000-4000-8000-0000000000f1', 'user', 'Member', 'member@example.test'),
  ('00000000-0000-4000-8000-0000000000e2', 'user', '', 'venue@example.test'),
  ('00000000-0000-4000-8000-0000000000e3', 'user', '', 'assessor@example.test'),
  ('00000000-0000-4000-8000-0000000000e4', 'user', '', 'disputer@example.test');
insert into public.verification_events (actor_id) values ('00000000-0000-4000-8000-0000000000e4');
insert into public.venue_profiles (owner_id, name) values ('00000000-0000-4000-8000-0000000000e2', 'Field');
insert into public.coach_skill_assessments (coach_id, athlete_id) values ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000f1');
insert into auth.mfa_factors (user_id) values ('00000000-0000-4000-8000-0000000000e1');
insert into auth.one_time_tokens (user_id, relates_to) values ('00000000-0000-4000-8000-0000000000e1', 'org@example.test');
insert into public.notifications (user_id) values ('00000000-0000-4000-8000-0000000000e1');
insert into public.guardian_links (guardian_id, athlete_id) values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000f1');
insert into public.team_staff (user_id) values ('00000000-0000-4000-8000-0000000000e1');
insert into public.coach_athlete_notes (coach_id) values ('00000000-0000-4000-8000-0000000000e1');
insert into public.organization_members (user_id) values ('00000000-0000-4000-8000-0000000000e1');
update public.profiles set province = 'Bangkok', team = 'FC', onboarding_persona = 'coach_organizer' where id = '00000000-0000-4000-8000-0000000000e1';
insert into auth.identities (user_id, provider, identity_data) values
  ('00000000-0000-4000-8000-0000000000c1', 'google', '{"email":"kid@example.test"}'),
  ('00000000-0000-4000-8000-0000000000e1', 'google', '{"email":"org@example.test"}'),
  ('00000000-0000-4000-8000-0000000000e1', 'email', '{"email":"org@example.test"}');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000051e', '00000000-0000-4000-8000-0000000000e1');
insert into auth.refresh_tokens (user_id, session_id, token) values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-00000000051e', 't');
insert into public.tournaments (name, organizer_id) values ('Cup', '00000000-0000-4000-8000-0000000000e1');
insert into public.team_members (athlete_id, invited_by) values ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b1');
insert into public.account_deletion_requests (user_id, email) values
  ('00000000-0000-4000-8000-0000000000c1', 'kid@example.test'), ('00000000-0000-4000-8000-0000000000e1', 'org@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'coach@example.test'), ('00000000-0000-4000-8000-0000000000d1', 'late@example.test'),
  ('00000000-0000-4000-8000-0000000000a1', 'admin@example.test'),
  ('00000000-0000-4000-8000-0000000000e2', 'venue@example.test'), ('00000000-0000-4000-8000-0000000000e3', 'assessor@example.test'),
  ('00000000-0000-4000-8000-0000000000e4', 'disputer@example.test');

create or replace function pg_temp.close_for(p_user text, p_who text) returns boolean language plpgsql as $$
declare v_id bigint; v_body jsonb;
begin
  select id into v_id from public.account_deletion_requests where user_id = p_user::uuid;
  v_body := public.complete_account_deletion_request(v_id);
  insert into answer values (p_who, v_body);
  return true;
exception when others then raise notice 'close %: %', p_who, sqlerrm; return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000f1'); set role authenticated;
insert into result values ('only_an_admin_closes', not pg_temp.close_for('00000000-0000-4000-8000-0000000000c1', 'member'));
reset role;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_c', pg_temp.close_for('00000000-0000-4000-8000-0000000000c1', 'kid'));
insert into result values ('_o', pg_temp.close_for('00000000-0000-4000-8000-0000000000e1', 'org'));
insert into result values ('_k', pg_temp.close_for('00000000-0000-4000-8000-0000000000b1', 'coach'));
insert into result values ('_d', pg_temp.close_for('00000000-0000-4000-8000-0000000000d1', 'late'));
insert into result values ('_v', pg_temp.close_for('00000000-0000-4000-8000-0000000000e2', 'venue'));
insert into result values ('_s', pg_temp.close_for('00000000-0000-4000-8000-0000000000e3', 'assessor'));
insert into result values ('_x', pg_temp.close_for('00000000-0000-4000-8000-0000000000e4', 'disputer'));
reset role;

select pg_temp.as_user('');
insert into result select 'clean_account_deleted_at_once', (select ok from result where check_name = '_c')
  and not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000c1')
  and not exists (select 1 from auth.identities where user_id = '00000000-0000-4000-8000-0000000000c1')
  and not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000000c1')
  and (select body ->> 'outcome' from answer where who = 'kid') = 'deleted';
insert into result select 'organizer_with_a_tournament_is_locked_not_deleted', (select ok from result where check_name = '_o')
  and (select email is null and phone is null and raw_user_meta_data = '{}'::jsonb and encrypted_password is null and banned_until > now() + interval '100 years'
       from auth.users where id = '00000000-0000-4000-8000-0000000000e1')
  and (select body ->> 'outcome' from answer where who = 'org') = 'locked'
  and exists (select 1 from public.tournaments where organizer_id = '00000000-0000-4000-8000-0000000000e1');
insert into result select 'locked_account_loses_name_email_sign_in_and_role',
  (select email is null and full_name is null and phone is null and province is null and team is null and onboarding_persona is null and role = 'user'
     from public.profiles where id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from auth.identities where user_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from auth.sessions where user_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from auth.refresh_tokens where user_id = '00000000-0000-4000-8000-0000000000e1')
  and (select completed_at is not null and email is null from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-0000000000e1');
insert into result select 'restrict_reference_also_locks', (select ok from result where check_name = '_k')
  and (select body ->> 'outcome' from answer where who = 'coach') = 'locked'
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000b1' and email is null)
  and exists (select 1 from public.team_members where invited_by = '00000000-0000-4000-8000-0000000000b1');
insert into result select 'unerased_data_still_refused_and_nothing_removed', not (select ok from result where check_name = '_d')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000d1' and email = 'late@example.test')
  and (select completed_at is null from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-0000000000d1');
insert into result select 'each_outcome_audited_without_the_email',
  (select count(1) from public.admin_audit_logs where action = 'account_deletion.completed') = 6
  and exists (select 1 from public.admin_audit_logs where after_data ->> 'outcome' = 'deleted' and after_data ->> 'user_id' = '00000000-0000-4000-8000-0000000000c1')
  and exists (select 1 from public.admin_audit_logs where after_data ->> 'outcome' = 'locked' and after_data ->> 'user_id' = '00000000-0000-4000-8000-0000000000e1' and after_data ->> 'blocked_by' <> '')
  and not exists (select 1 from public.admin_audit_logs where coalesce(before_data::text, '') || coalesce(after_data::text, '') || summary like '%@example.test%');
insert into result select 'what_others_rely_on_is_never_cascaded_away', (select ok from result where check_name = '_v') and (select ok from result where check_name = '_s')
  and (select body ->> 'outcome' from answer where who = 'venue') = 'locked' and exists (select 1 from public.venue_profiles where owner_id = '00000000-0000-4000-8000-0000000000e2')
  and (select body ->> 'outcome' from answer where who = 'assessor') = 'locked' and exists (select 1 from public.coach_skill_assessments where coach_id = '00000000-0000-4000-8000-0000000000e3');
insert into result select 'an_append_only_log_that_refuses_the_cascade_locks_instead', (select ok from result where check_name = '_x')
  and (select body ->> 'outcome' from answer where who = 'disputer') = 'locked'
  and exists (select 1 from public.verification_events where actor_id = '00000000-0000-4000-8000-0000000000e4');
insert into result select 'a_lock_clears_every_sign_in_trace', (select email_change = '' and recovery_token = '' and raw_app_meta_data = '{}'::jsonb from auth.users where id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from auth.mfa_factors where user_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from auth.one_time_tokens where user_id = '00000000-0000-4000-8000-0000000000e1');
-- Guardian links stay: they are the record of a minor's consent (review, 3 Dec 2026).
insert into result select 'a_lock_clears_own_rows_but_keeps_consent_records', not exists (select 1 from public.notifications where user_id = '00000000-0000-4000-8000-0000000000e1')
  and exists (select 1 from public.guardian_links where guardian_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from public.team_staff where user_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from public.coach_athlete_notes where coach_id = '00000000-0000-4000-8000-0000000000e1')
  and not exists (select 1 from public.organization_members where user_id = '00000000-0000-4000-8000-0000000000e1');
delete from result where check_name like '\_%';
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('a_locked_request_does_not_close_twice', not pg_temp.close_for('00000000-0000-4000-8000-0000000000e1', 'again'));
insert into result values ('an_admin_cannot_close_their_own_request', not pg_temp.close_for('00000000-0000-4000-8000-0000000000a1', 'self'));
reset role;
select pg_temp.as_user('');
insert into result select 'the_admin_and_others_untouched', exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000a1' and email = 'admin@example.test')
  and exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000f1' and email = 'member@example.test');

alter table public.verification_events disable trigger verification_events_append_only; delete from public.verification_events; alter table public.verification_events enable trigger verification_events_append_only;
delete from public.venue_profiles; delete from public.sponsor_profiles; delete from public.coach_skill_assessments; delete from public.match_result_submissions; delete from public.notifications; delete from public.guardian_links; delete from public.team_announcement_recipients; delete from public.scout_shortlists; delete from public.organization_members; delete from public.team_staff; delete from public.coach_athlete_notes; delete from public.organizer_requests; delete from auth.mfa_factors; delete from auth.one_time_tokens;
delete from public.team_members; delete from public.tournaments; delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles;
delete from auth.refresh_tokens; delete from auth.sessions; delete from auth.identities; delete from auth.users;
select check_name, ok from result order by check_name;
