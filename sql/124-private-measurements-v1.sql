-- Depends on SQL58 and SQL108. Private journal, independent of the athlete profile's shared weight.
begin;
set local lock_timeout = '3s';

-- Closed by default even over PostgREST. Only a reviewed administrator
-- operation can admit a pilot profile. Admission is never consent.
create table if not exists public.measurement_access (
  user_id uuid primary key references public.athlete_profiles(user_id) on delete cascade
);
alter table public.measurement_access enable row level security;
revoke all on public.measurement_access from public, anon, authenticated;
grant select on public.measurement_access to authenticated;
drop policy if exists read_own_access on public.measurement_access;
create policy read_own_access on public.measurement_access for select to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18);

-- SQL108 delete_my_athlete_data deletes athlete_profiles. Both cascades apply
-- even if the auth account is retained or locked (SQL119).
create table if not exists public.measurement_consent (
  user_id uuid primary key default auth.uid() references public.athlete_profiles(user_id) on delete cascade,
  adult_confirmed boolean not null check (adult_confirmed),
  accepted_at timestamptz not null default now(),
  version text not null check (version = 'v1')
);
alter table public.measurement_consent enable row level security;
revoke all on public.measurement_consent from public, anon, authenticated;
grant select, delete on public.measurement_consent to authenticated;
grant insert (user_id, version, adult_confirmed) on public.measurement_consent to authenticated;
drop policy if exists own_consent on public.measurement_consent;
create policy own_consent on public.measurement_consent for all to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18)
with check (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18
  and exists (select 1 from public.measurement_access where user_id = (select auth.uid())));

create or replace function public.clear_ineligible_journal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.birth_date is null or age((now() at time zone 'Asia/Bangkok')::date, new.birth_date) < interval '18 years' then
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

create table if not exists public.training_measurements (
  user_id uuid not null default auth.uid() references public.measurement_consent(user_id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,1) not null check (weight_kg between 1 and 999),
  waist_cm numeric(5,1) not null check (waist_cm between 1 and 999),
  primary key (user_id, measured_on)
);
alter table public.training_measurements enable row level security;
revoke all on public.training_measurements from public, anon, authenticated;
grant select, insert, update, delete on public.training_measurements to authenticated;
drop policy if exists own_adult_journal on public.training_measurements;
create policy own_adult_journal on public.training_measurements for all to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18)
with check (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18
  and exists (select 1 from public.measurement_access where user_id = (select auth.uid()))
  and measured_on <= (now() at time zone 'Asia/Bangkok')::date);
commit;
