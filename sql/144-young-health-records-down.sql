-- Rollback of SQL144, as postgres, on the project it was applied to. People under 20 can save effort, height, self-tests and runs
-- again, and a public profile's height is readable again. What SQL144 deleted does NOT come back.
-- terms_acceptances and accept_terms STAY: they are the record of who accepted what, and nothing else depends on them.

begin;
set local lock_timeout = '5s';

drop trigger if exists training_checkins_young_health on public.training_checkins;
drop trigger if exists athlete_profiles_young_health on public.athlete_profiles;
drop trigger if exists athlete_profiles_young_health_settle on public.athlete_profiles;
drop trigger if exists run_logs_health_record_gate on public.run_logs;
drop trigger if exists run_goals_health_record_gate on public.run_goals;
do $$
declare
  v_home text := pg_get_functiondef(to_regprocedure('public.my_profile_home(text,text)'));
begin
  if to_regclass('public.athlete_self_tests') is not null then
    drop trigger if exists athlete_self_tests_health_record_gate on public.athlete_self_tests;
  end if;
  if position('public.my_athlete_height() as height_cm' in v_home) > 0 then
    execute replace(v_home, 'public.my_athlete_height() as height_cm', 'ap.height_cm');
  end if;
end;
$$;
grant select (height_cm) on public.athlete_profiles to anon, authenticated;
drop function if exists public.my_athlete_height();
drop function if exists public.training_checkins_young_health();
drop function if exists public.athlete_profiles_young_health();
drop function if exists public.athlete_profiles_young_health_settle();
drop function if exists public.health_record_gate();
drop function if exists public.health_record_adult(date);
drop function if exists public.health_consents_on();

notify pgrst, 'reload schema';

commit;
