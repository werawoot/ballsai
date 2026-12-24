-- Sandbox only for SQL127. NEVER run on Staging or Production. On a throwaway copy of the d126
-- database after sql/checks/127-sandbox-base.sql (it says what else it needs): apply sql/127-training-guardian-gate-v1.sql (twice), then this file. Every row true.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
begin;
create temp table result (check_name text, ok boolean);
grant all on result to anon, authenticated;
-- a1 no birth date; a2 turns 11 today; a3 turns 11 tomorrow; a4 under 11 with a guardian (a9);
-- a5 an adult; a9 the guardian.
insert into auth.users (id, email) select ('00000000-0000-4000-8000-0000000127a' || n)::uuid, 'u127' || n || '@example.test' from generate_series(1, 9) n;
insert into public.profiles (id, full_name) select ('00000000-0000-4000-8000-0000000127a' || n)::uuid, 'U' || n from generate_series(1, 9) n on conflict (id) do nothing;
insert into public.athlete_profiles (user_id, display_name, birth_date) values
  ('00000000-0000-4000-8000-0000000127a1', '', null),
  ('00000000-0000-4000-8000-0000000127a2', '', (public.training_today() - interval '11 years')::date),
  ('00000000-0000-4000-8000-0000000127a3', '', (public.training_today() - interval '11 years')::date + 1),
  ('00000000-0000-4000-8000-0000000127a4', '', (public.training_today() - interval '8 years')::date),
  ('00000000-0000-4000-8000-0000000127a5', '', (public.training_today() - interval '30 years')::date);
insert into public.guardian_links (guardian_id, athlete_id, status, consent_at, consent_version, requested_at) values
  ('00000000-0000-4000-8000-0000000127a9', '00000000-0000-4000-8000-0000000127a4', 'accepted', now(), 'guardian-link-v1', now()),
  ('00000000-0000-4000-8000-0000000127a9', '00000000-0000-4000-8000-0000000127a3', 'pending', now(), 'guardian-link-v1', now());

-- What happens when p_who runs p_sql as a signed-in person: 'ok' or the message.
create function pg_temp.try_as(p_who text, p_sql text) returns text language plpgsql as $f$
declare v_id text := '00000000-0000-4000-8000-0000000127a' || p_who; v_out text := 'ok';
begin
  perform set_config('request.jwt.claim.sub', v_id, true), set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute replace(p_sql, '$me', quote_literal(v_id)); exception when others then v_out := sqlerrm; end;
  reset role;
  return v_out;
end $f$;
create function pg_temp.start_as(p_who text) returns text language sql as $f$
  select pg_temp.try_as(p_who, 'insert into public.training_enrollments (athlete_id, program_id, weekdays, start_date) values ($me, ''u10-foundation-01'', array[0,2]::smallint[], public.training_today())') $f$;

insert into result select 'no_birth_date_refused', pg_temp.start_as('1') = 'TRAINING_BIRTH_DATE_REQUIRED';
insert into result select 'eleven_today_starts', pg_temp.start_as('2') = 'ok';
insert into result select 'eleven_tomorrow_refused_even_pending', pg_temp.start_as('3') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'under_11_with_guardian_starts', pg_temp.start_as('4') = 'ok';
insert into result select 'adult_starts', pg_temp.start_as('5') = 'ok';
insert into result select 'under_11_run_refused', pg_temp.try_as('3', 'select public.add_my_run(gen_random_uuid(), public.training_today(), 1000, 600)') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'under_11_run_goal_refused', pg_temp.try_as('3', 'select public.set_my_run_goal(''runs'', 2)') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'under_11_self_test_refused', pg_temp.try_as('3', 'select public.record_my_self_test(''plank'', 30)') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'under_11_goal_refused', pg_temp.try_as('3', 'select public.set_my_training_goal(''speed'')') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'no_birth_date_run_refused', pg_temp.try_as('1', 'select public.add_my_run(gen_random_uuid(), public.training_today(), 1000, 600)') = 'TRAINING_BIRTH_DATE_REQUIRED';
insert into result select 'no_birth_date_self_test_refused', pg_temp.try_as('1', 'select public.record_my_self_test(''plank'', 30)') = 'TRAINING_BIRTH_DATE_REQUIRED';
insert into result select 'not_an_athlete_run_ok', pg_temp.try_as('8', 'select public.add_my_run(gen_random_uuid(), public.training_today(), 1000, 600)') = 'ok';
insert into result select 'guardian_run_ok', pg_temp.try_as('4', 'select public.add_my_run(gen_random_uuid(), public.training_today(), 1000, 600)') = 'ok';
insert into result select 'other_person_learns_nothing',
  pg_temp.try_as('5', 'insert into public.training_enrollments (athlete_id, program_id, weekdays, start_date) values (''00000000-0000-4000-8000-0000000127a3'', ''u10-ball-mastery-01'', array[0,2]::smallint[], public.training_today())')
    like '%row-level security%';
insert into result select 'cannot_call_directly', pg_temp.try_as('5', 'select public.training_guardian_gate()') like '%permission denied%';
-- The guardian ends the link: saving stops, stopping the programme still works, restarting does not.
insert into result select 'revoke_ok', pg_temp.try_as('9', 'select public.revoke_guardian_link(id) from public.guardian_links where athlete_id = ''00000000-0000-4000-8000-0000000127a4''') = 'ok';
insert into result select 'checkin_after_revoke_refused', pg_temp.try_as('4', 'insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) select id, athlete_id, public.training_today(), 1 from public.training_enrollments where athlete_id = $me') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'change_days_after_revoke_ok', pg_temp.try_as('4', 'update public.training_enrollments set weekdays = array[1,3]::smallint[], status = ''active'' where athlete_id = $me') = 'ok';
insert into result select 'stop_after_revoke_ok', pg_temp.try_as('4', 'update public.training_enrollments set status = ''stopped'' where athlete_id = $me') = 'ok';
insert into result select 'restart_after_revoke_refused', pg_temp.try_as('4', 'update public.training_enrollments set status = ''active'' where athlete_id = $me') = 'TRAINING_GUARDIAN_REQUIRED';
insert into result select 'adult_checkin_ok', pg_temp.try_as('5', 'insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) select id, athlete_id, public.training_today(), 1 from public.training_enrollments where athlete_id = $me') = 'ok';
select check_name, ok from result;
do $$ begin if exists (select 1 from result where ok is not true) then raise exception 'SQL127 sandbox test failed'; end if; end $$;
rollback;
