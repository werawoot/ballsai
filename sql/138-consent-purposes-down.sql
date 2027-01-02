-- Rollback of SQL138, as postgres, on the project it was applied to. The app goes back to the one box of SQL21.
-- It stops when somebody has given a consent: those rows are the evidence, so save them first and say so to the owner.
-- Efforts, heights and public profiles that start_consent_version took away do NOT come back.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.consent_records') is not null then
    if exists (select 1 from public.consent_records) then raise exception 'SQL138 down: consent_records is not empty'; end if;
  end if;
end;
$$;

drop trigger if exists training_checkins_health_consent on public.training_checkins;
drop trigger if exists athlete_profiles_purpose_consent on public.athlete_profiles;
drop trigger if exists athlete_profiles_purpose_recorded on public.athlete_profiles;
drop trigger if exists guardian_links_consent_end on public.guardian_links;
drop function if exists public.start_consent_version(text), public.consent_form(uuid[]), public.set_consent(uuid, text, boolean, text),
  public.request_guardian_link_with_consents(text, text, boolean, boolean), public.guardian_links_consent_end(), public.athlete_profiles_purpose_recorded(),
  public.athlete_profiles_purpose_consent(), public.training_checkins_health_consent(), public.consent_settle(uuid), public.consent_allows(uuid, text, date),
  public.consent_adult(date), public.consent_version_now();
drop table if exists public.consent_records, public.consent_versions;
drop function if exists public.consent_version_kept();
grant execute on function public.request_guardian_link(text, boolean) to authenticated;

commit;
