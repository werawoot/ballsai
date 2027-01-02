-- Read-only postcheck for SQL144, the project you are on.
-- Expected: triggers 5, or 6 where self_tests_table is true; efforts, heights, runs, run_goals and self_tests 0 (efforts and heights may be
-- more where a version of SQL138's consents is on); height_open false; own_height, home_ok, terms_ready and signed_out_closed true;
-- profiles as the precheck counted; fingerprint the one in the runbook.
-- No backslash or asterisk, so it survives copy and paste from chat.

with young as (
  select p.user_id, p.height_cm from public.athlete_profiles p where not public.health_record_adult(p.birth_date)
)
select (select count(1) from pg_trigger where not tgisinternal and tgenabled = 'O' and tgname in ('training_checkins_young_health', 'athlete_profiles_young_health',
          'athlete_profiles_young_health_settle', 'run_logs_health_record_gate', 'run_goals_health_record_gate', 'athlete_self_tests_health_record_gate')) as triggers,
       to_regclass('public.athlete_self_tests') is not null as self_tests_table,
       (select count(1) from public.training_checkins c where c.effort is not null and exists (select 1 from young y where y.user_id = c.athlete_id)) as efforts,
       (select count(1) from young where height_cm is not null) as heights,
       (select count(1) from public.run_logs r where not exists (select 1 from public.athlete_profiles p where p.user_id = r.user_id and public.health_record_adult(p.birth_date))) as runs,
       (select count(1) from public.run_goals g where not exists (select 1 from public.athlete_profiles p where p.user_id = g.user_id and public.health_record_adult(p.birth_date))) as run_goals,
       case when to_regclass('public.athlete_self_tests') is null then 0 else
         (xpath('/row/n/text()', query_to_xml('select count(1) as n from public.athlete_self_tests s where not exists (select 1 from public.athlete_profiles p where p.user_id = s.athlete_id and public.health_record_adult(p.birth_date))', false, true, '')))[1]::text::integer end as self_tests,
       has_column_privilege('anon', 'public.athlete_profiles', 'height_cm', 'SELECT') or has_column_privilege('authenticated', 'public.athlete_profiles', 'height_cm', 'SELECT') as height_open,
       has_function_privilege('authenticated', 'public.my_athlete_height()', 'EXECUTE') and has_column_privilege('authenticated', 'public.athlete_profiles', 'height_cm', 'UPDATE') as own_height,
       (select position('ap.height_cm' in prosrc) = 0 and position('public.my_athlete_height()' in prosrc) > 0 from pg_proc where oid = to_regprocedure('public.my_profile_home(text,text)')) as home_ok,
       (select relrowsecurity from pg_class where oid = to_regclass('public.terms_acceptances'))
         and has_function_privilege('authenticated', 'public.accept_terms(date, date)', 'EXECUTE')
         and not has_table_privilege('authenticated', 'public.terms_acceptances', 'INSERT') as terms_ready,
       not has_function_privilege('anon', 'public.accept_terms(date, date)', 'EXECUTE') and not has_function_privilege('anon', 'public.my_athlete_height()', 'EXECUTE')
         and not has_table_privilege('anon', 'public.terms_acceptances', 'SELECT') as signed_out_closed,
       (select left(md5(string_agg(prosrc, '' order by proname)), 8) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('health_record_adult',
          'health_consents_on', 'training_checkins_young_health', 'athlete_profiles_young_health', 'athlete_profiles_young_health_settle', 'health_record_gate',
          'accept_terms', 'my_athlete_height')) as fingerprint,
       (select count(1) from public.athlete_profiles) as profiles;
