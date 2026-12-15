-- Apply after SQL124, before any invitations. Never implicitly migrate v1 consent.
begin;
lock table public.measurement_access, public.measurement_consent, public.training_measurements in access exclusive mode;
do $$ begin
  if exists(select from public.measurement_access) or exists(select from public.measurement_consent)
    or exists(select from public.training_measurements) then
    raise exception 'Expected unopened pilot';
  end if;
end $$;
alter table public.measurement_consent drop constraint measurement_consent_version_check,
  add constraint measurement_consent_version_check check (version = 'v2');
alter table public.training_measurements
  alter column weight_kg drop not null, alter column waist_cm drop not null,
  drop constraint if exists journal_not_empty,
  add constraint journal_not_empty check (weight_kg is not null or waist_cm is not null);

drop policy if exists read_own_access on public.measurement_access;
create policy read_own_access on public.measurement_access for select to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 20);

drop policy if exists own_consent on public.measurement_consent;
create policy own_consent on public.measurement_consent for all to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 20)
with check (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 20
  and exists (select 1 from public.measurement_access where user_id = (select auth.uid())));

create or replace function public.clear_ineligible_journal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.birth_date is null or age((now() at time zone 'Asia/Bangkok')::date, new.birth_date) < interval '20 years' then
    delete from public.measurement_access where user_id = old.user_id;
    delete from public.measurement_consent where user_id = old.user_id;
  end if;
  return new;
end;
$$;
revoke all on function public.clear_ineligible_journal() from public, anon, authenticated;
drop trigger if exists clear_ineligible_journal on public.athlete_profiles;
create trigger clear_ineligible_journal after update of birth_date on public.athlete_profiles
for each row execute function public.clear_ineligible_journal();

drop policy if exists own_adult_journal on public.training_measurements;
create policy own_adult_journal on public.training_measurements for all to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 20)
with check (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 20
  and exists (select 1 from public.measurement_access where user_id = (select auth.uid()))
  and measured_on > (now() at time zone 'Asia/Bangkok')::date - 365
  and measured_on <= (now() at time zone 'Asia/Bangkok')::date);

-- Daily expiry spans accounts, unlike the user-first primary key.
create index if not exists training_measurements_expiry_idx on public.training_measurements(measured_on);

create or replace function public.purge_expired_measurements()
returns void language sql security invoker set search_path = '' as $$
  delete from public.training_measurements
  where measured_on <= (now() at time zone 'Asia/Bangkok')::date - 365
$$;
revoke all on function public.purge_expired_measurements() from public, anon, authenticated;
commit;
