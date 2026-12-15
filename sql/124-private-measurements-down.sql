-- Disable the UI first. Refuse rollback with live consent or linked data.
begin;
set local lock_timeout = '3s';
lock table public.measurement_consent in access exclusive mode;
do $$ begin
  if exists (select from public.measurement_consent) then raise exception 'Journal still in use'; end if;
end $$;
drop trigger if exists clear_ineligible_journal on public.athlete_profiles;
drop function if exists public.clear_ineligible_journal();
drop table public.training_measurements;
drop table public.measurement_consent;
drop table public.measurement_access;
commit;
