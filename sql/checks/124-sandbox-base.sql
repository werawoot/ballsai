-- Disposable empty local database ONLY. Model the relevant SQL58 and SQL108 behavior.
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('request.jwt.claim.sub')::uuid
$$;
create table public.athlete_profiles (user_id uuid primary key, birth_date date);
create function public.public_athlete_age(uuid) returns integer language sql stable security definer set search_path = '' as $$
  select extract(year from age((now() at time zone 'Asia/Bangkok')::date, birth_date))::int
  from public.athlete_profiles where user_id = $1 and user_id = auth.uid()
$$;
create function public.delete_my_athlete_data() returns void language sql security definer set search_path = '' as $$
  delete from public.athlete_profiles where user_id = auth.uid()
$$;
