-- Depends on SQL58. Private journal, independent of the athlete profile's shared weight.
begin;
create table public.training_measurements (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,1) not null check (weight_kg between 1 and 999),
  waist_cm numeric(5,1) not null check (waist_cm between 1 and 999),
  primary key (user_id, measured_on)
);
alter table public.training_measurements enable row level security;
revoke all on public.training_measurements from public, anon, authenticated;
grant select, insert, update, delete on public.training_measurements to authenticated;
create policy own_adult_journal on public.training_measurements for all to authenticated
using (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18)
with check (user_id = (select auth.uid()) and (select public.public_athlete_age(auth.uid())) >= 18
  and measured_on <= (now() at time zone 'Asia/Bangkok')::date);
commit;
