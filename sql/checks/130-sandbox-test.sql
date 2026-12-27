-- Sandbox only for SQL130. NEVER run on Staging or Production. After sql/checks/129-sandbox-base.sql, sql/63 and sql/129 (v1)
-- in a throwaway local database: this file's first statements stand in for SQL107, then sql/130 runs twice, then the checks.
--   psql -d d130 -v file=/path/to/sql/130-training-days-change-v1.sql -f sql/checks/130-sandbox-test.sql
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
set check_function_bodies = off;
create or replace function public.athlete_weight_kg(uuid) returns numeric language sql as $$ select null::numeric $$;
create or replace function public.my_profile_home(p_sport text, p_season text) returns jsonb language sql stable as $$ select null::jsonb $$;
\ir :file
\ir :file
begin;
create temp table result (check_name text, ok boolean);
grant all on result to authenticated;
insert into auth.users (id) values ('00000000-0000-4000-8000-000000130001'), ('00000000-0000-4000-8000-000000130002');
insert into public.athlete_profiles select id, '2010-01-01' from auth.users where id::text like '%13000%';
insert into public.training_enrollments (id, athlete_id, program_id, weekdays, start_date) select id, id, 'u10-foundation-01', array[0, 2]::smallint[], public.training_today() - 10 from auth.users where id::text like '%13000%';
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000130001', true);
create function pg_temp.try(p_from integer, p_kept integer[]) returns boolean language plpgsql as $$ begin
  update public.training_enrollments set weekdays = array[1, 3], days_from = start_date + p_from, kept_dates = array(select start_date + n from unnest(p_kept) n) where athlete_id = auth.uid();
  return found; exception when check_violation then return false; end $$;
set local role authenticated;
insert into result select 'own_change_saved', pg_temp.try(10, array[0, 3, 7]);
insert into result select 'same_change_again', pg_temp.try(10, array[0, 3, 7]);
insert into result select 'refused_kept_after_the_change', not pg_temp.try(5, array[0, 7]);
insert into result select 'refused_kept_before_the_start', not pg_temp.try(5, array[-1]);
insert into result select 'refused_change_before_the_start', not pg_temp.try(-1, array[]::integer[]);
insert into result select 'refused_too_many', not pg_temp.try(100, array(select generate_series(0, 60)));
do $$ begin update public.training_enrollments set start_date = start_date - 1; insert into result values ('refused_another_start', false);
exception when insufficient_privilege then insert into result values ('refused_another_start', true); end $$;
do $$ declare n integer; begin update public.training_enrollments set weekdays = array[5, 6] where athlete_id <> auth.uid(); get diagnostics n = row_count;
  insert into result values ('nobody_elses_row', n = 0); end $$;
reset role;
insert into result select 'kept_as_saved', kept_dates = array[start_date, start_date + 3, start_date + 7] from public.training_enrollments where athlete_id = '00000000-0000-4000-8000-000000130001';
select check_name, ok from result order by ok, check_name;
rollback;
