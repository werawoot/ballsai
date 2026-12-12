-- Sandbox only for SQL123. NEVER run on Staging or Production. On a throwaway database with
-- SQL63 (training) applied (in the d1 sandbox: the SQL120 chain, a stub
-- public.is_accepted_guardian_for returning false, then sql/63-training-v1.sql):
--   psql -d <db> -f sql/checks/123-sandbox-test.sql   (seeds one athlete; before SQL123 the checks fail)
--   psql -d <db> -f sql/123-session-record-v1.sql
--   psql -d <db> -f sql/checks/123-sandbox-test.sql   (after: every row true; apply SQL123 again and
--   run this once more: still every row true)
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
\set ON_ERROR_STOP 0
create temp table result (check_name text, ok boolean);
grant all on result to anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_class where relname = 'sql123_seeded') then
    insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000123a1', 'athlete123@example.test') on conflict do nothing;
    insert into public.profiles (id, full_name) values ('00000000-0000-4000-8000-0000000123a1', 'Athlete') on conflict (id) do nothing;
    insert into public.athlete_profiles (user_id, display_name) values ('00000000-0000-4000-8000-0000000123a1', 'Athlete') on conflict do nothing;
    insert into public.training_enrollments (id, athlete_id, program_id, weekdays, start_date, status)
      values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', 'u10-foundation-01', array[0,1,2,3,4,5]::smallint[], public.training_today(), 'active');
    -- A check-in from before SQL123: it keeps NULL (not recorded), never 0.
    insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done)
      values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today() - 3, 5);
    create table public.sql123_seeded (at timestamptz default now());
  end if;
end $$;

insert into result select 'columns_exist', (select count(1) = 2 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name in ('seconds_trained', 'effort'));
insert into result select 'checks_validated', (select count(1) = 2 and bool_and(convalidated) from pg_constraint where conname in ('training_checkins_seconds_trained_check', 'training_checkins_effort_check'));
insert into result select 'old_checkin_stays_not_recorded', (select seconds_trained is null and effort is null from public.training_checkins where session_date = public.training_today() - 3);
insert into result select 'no_update_grant', not has_table_privilege('authenticated', 'public.training_checkins', 'UPDATE');

-- As the athlete: one insert with all three values; a retry is refused by the unique key.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000123a1', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000123a1","role":"authenticated"}', false);
set role authenticated;
delete from public.training_checkins where session_date in (public.training_today(), public.training_today() - 2);
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done, seconds_trained, effort)
  values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today(), 6, 512, 3);
insert into result select 'athlete_saves_minutes_and_effort', (select seconds_trained = 512 and effort = 3 from public.training_checkins where session_date = public.training_today());
do $$ begin
  insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done, seconds_trained, effort)
    values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today(), 6, 600, 2);
  insert into result values ('retry_is_one_row', false);
exception when unique_violation then insert into result values ('retry_is_one_row', true);
end $$;
do $$ begin
  insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort)
    values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today() - 1, 1, 5);
  insert into result values ('effort_above_4_refused', false);
exception when check_violation then insert into result values ('effort_above_4_refused', true);
end $$;
do $$ begin
  insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done, seconds_trained)
    values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today() - 1, 1, -5);
  insert into result values ('negative_seconds_refused', false);
exception when check_violation then insert into result values ('negative_seconds_refused', true);
end $$;
do $$ begin
  insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done)
    values ('00000000-0000-4000-8000-0000000123e1', '00000000-0000-4000-8000-0000000123a1', public.training_today() - 2, 4);
  insert into result values ('logging_without_minutes_still_works', true);
exception when others then insert into result values ('logging_without_minutes_still_works', false);
end $$;
reset role;

-- Signed out: nothing to read.
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
do $$ begin
  perform 1 from public.training_checkins;
  insert into result values ('signed_out_cannot_read', false);
exception when insufficient_privilege then insert into result values ('signed_out_cannot_read', true);
end $$;
reset role;

select check_name, ok from result order by check_name;
select count(1) filter (where ok) || ' of ' || count(1) || ' true' as summary from result;
