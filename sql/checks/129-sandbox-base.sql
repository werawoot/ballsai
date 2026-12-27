-- Sandbox only for SQL129. NEVER run on Staging or Production. In an empty local database whose name starts with d1:
-- this file, sql/63-training-v1.sql, sql/129-training-reminders-v1.sql (twice), then sql/checks/129-sandbox-test.sql.
-- Short stand-ins for what Supabase and earlier files provide: auth, Vault, pg_net and the tables SQL129 leans on.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth; create schema vault; create schema net;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, role text);
create table public.athlete_profiles (user_id uuid primary key references auth.users(id) on delete cascade, birth_date date);
create table public.guardian_links (id uuid primary key default gen_random_uuid(), guardian_id uuid not null references auth.users(id) on delete cascade,
  athlete_id uuid not null references public.athlete_profiles(user_id) on delete cascade, status text not null, consent_at timestamptz, unique (guardian_id, athlete_id));
create table public.account_deletion_requests (id bigint generated always as identity primary key, user_id uuid not null unique references auth.users(id) on delete cascade, completed_at timestamptz);
create function public.is_admin() returns boolean language sql stable as $$ select false $$;
create function public.is_accepted_guardian_for(p uuid) returns boolean language sql stable as $$ select false $$;
create view vault.decrypted_secrets as select 'training_push_key'::text as name, repeat('ab', 32) as decrypted_secret;
create table net.sent (id bigint generated always as identity primary key, url text, body jsonb);
create table net._http_response (id bigint, status_code integer, content text);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 2000)
returns bigint language sql as $$ insert into net.sent (url, body) values ($1, $2) returning id $$;
