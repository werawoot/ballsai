-- Sandbox only for SQL126. NEVER run on Staging or Production. On a throwaway copy of the d123
-- database (SQL123's sandbox): apply sql/126-training-funnel-v1.sql, then this file. Every row true.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
begin;
create temp table result (check_name text, ok boolean);
create temp table before_counts (j jsonb);
grant all on result, before_counts to anon, authenticated;
-- a0 admin; a1 only signs up; a2 has a profile; a3 starts; a4 trains 3 days in week one;
-- a5 trains on day 0 and day 8; a6 as a4 but signed up 60 days ago.
insert into auth.users (id, email) select ('00000000-0000-4000-8000-0000000126a' || n)::uuid, 'u126' || n || '@example.test' from generate_series(0, 6) n;
insert into public.profiles (id, full_name) select ('00000000-0000-4000-8000-0000000126a' || n)::uuid, 'U' || n from generate_series(0, 6) n on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-0000000126a0';
update public.profiles set created_at = now() - interval '90 days' where id::text not like '%126a%';
update public.profiles set created_at = now() - interval '60 days' where id = '00000000-0000-4000-8000-0000000126a6';
insert into public.athlete_profiles (user_id, display_name) select ('00000000-0000-4000-8000-0000000126a' || n)::uuid, 'U' || n from generate_series(2, 6) n;
insert into public.training_enrollments (athlete_id, program_id, weekdays, start_date, status)
  select ('00000000-0000-4000-8000-0000000126a' || n)::uuid, 'u10-foundation-01', array[0,2]::smallint[], current_date - 20, case when n = 3 then 'stopped' else 'active' end from generate_series(3, 6) n;
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done)
  select e.id, e.athlete_id, current_date - 20 + d, 1 from public.training_enrollments e
  join lateral unnest(case right(e.athlete_id::text, 1) when '4' then array[0,2,4] when '5' then array[0,8] when '6' then array[0,2,4] else array[]::int[] end) d on true
  where e.athlete_id::text like '%126a%';

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000126a0', false), set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000126a0","role":"authenticated"}', false);
set role authenticated;
insert into result select 'counts_30_days', public.admin_training_funnel(30) = '{"days":30,"signed_up":6,"athletes":4,"started":3,"trained":2,"trained_3":1,"returned":1}'::jsonb;
insert into result select 'older_account_in_60_plus', (public.admin_training_funnel(61) ->> 'trained_3')::int = 2;
insert into result select 'days_are_bounded', (public.admin_training_funnel(100000) ->> 'days')::int = 365 and (public.admin_training_funnel(-5) ->> 'days')::int = 1 and (public.admin_training_funnel(null) ->> 'days')::int = 30;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000126a4', false), set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000126a4","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  perform public.admin_training_funnel(30); insert into result values ('non_admin_refused', false);
exception when insufficient_privilege then insert into result values ('non_admin_refused', true); end $$;
reset role;
set role anon;
do $$ begin
  perform public.admin_training_funnel(30); insert into result values ('signed_out_refused', false);
exception when insufficient_privilege then insert into result values ('signed_out_refused', true); end $$;
reset role;
select check_name, ok from result order by 1;
rollback;
