-- Read-only precheck for SQL144, the project you are on.
-- Before: needs_ok true, already_there false, home_reads_height 1 (0 after a first run), other_readers empty.
-- efforts, heights, runs, run_goals and self_tests are how many rows of people under 20, or with no birth date, lose their value or are
-- DELETED: write them down and tell the owner before Production. With SQL138's consents on, efforts and heights are left to it.
-- No backslash or asterisk, so it survives copy and paste from chat.

with young as (
  select p.user_id, p.height_cm from public.athlete_profiles p
  where not coalesce(p.birth_date <= (public.training_today() - interval '20 years')::date, false)
), home as (
  select pg_get_functiondef(to_regprocedure('public.my_profile_home(text,text)')) as def
)
select to_regprocedure('public.my_athlete_private()') is not null and to_regprocedure('public.training_guardian_gate()') is not null
         and to_regclass('public.run_logs') is not null and to_regclass('public.run_goals') is not null
         and not has_table_privilege('anon', 'public.athlete_profiles', 'SELECT')
         and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort') as needs_ok,
       to_regprocedure('public.health_record_adult(date)') is not null as already_there,
       to_regclass('public.athlete_self_tests') is not null as self_tests_table,
       to_regprocedure('public.consent_version_now()') is not null as consents_table,
       (select (length(def) - length(replace(def, 'ap.height_cm', ''))) / length('ap.height_cm') from home) as home_reads_height,
       (select string_agg(p.proname, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace and not p.prosecdef
          and p.prosrc like '%height_cm%' and p.proname <> 'my_profile_home') as other_readers,
       (select count(1) from public.training_checkins c where c.effort is not null and exists (select 1 from young y where y.user_id = c.athlete_id)) as efforts,
       (select count(1) from young where height_cm is not null) as heights,
       (select count(1) from public.run_logs r where exists (select 1 from young y where y.user_id = r.user_id)
          or not exists (select 1 from public.athlete_profiles p where p.user_id = r.user_id)) as runs,
       (select count(1) from public.run_goals g where exists (select 1 from young y where y.user_id = g.user_id)
          or not exists (select 1 from public.athlete_profiles p where p.user_id = g.user_id)) as run_goals,
       case when to_regclass('public.athlete_self_tests') is null then 0 else
         (xpath('/row/n/text()', query_to_xml('select count(1) as n from public.athlete_self_tests s where not exists (select 1 from public.athlete_profiles p where p.user_id = s.athlete_id and p.birth_date <= (public.training_today() - interval ''20 years'')::date)', false, true, '')))[1]::text::integer end as self_tests,
       (select count(1) from public.athlete_profiles) as profiles;
