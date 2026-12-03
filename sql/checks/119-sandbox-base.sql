-- Sandbox only for SQL119. Never run on Staging or Production: it creates tables and schemas.
-- After the SQL112 chain (sql/checks/111-sandbox-base.sql, sql/111-account-deletion-close-v1.sql,
-- sql/checks/112-sandbox-base.sql, sql/112-account-deletion-close-checks-v1.sql):
--   psql -d <db> -f sql/checks/119-sandbox-base.sql
--   psql -d <db> -f sql/checks/119-sandbox-test.sql      (before SQL119: 5 of 10 not true)
--   psql -d <db> -f sql/119-account-removal-v1.sql
--   psql -d <db> -f sql/checks/119-sandbox-test.sql      (after: 10 of 10 true)
-- The parts of Supabase SQL119 touches, as Staging has them (read 3 Dec 2026): auth.users' sign-in
-- columns, auth.identities and auth.sessions (on delete cascade), auth.refresh_tokens, the profile
-- columns, and two kinds of reference that stop a delete: one on profiles with no action
-- (tournaments.organizer_id) and one on auth.users with restrict (team_members.invited_by).
alter table auth.users add column if not exists email text;
alter table auth.users add column if not exists phone text;
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists raw_user_meta_data jsonb;
alter table auth.users add column if not exists banned_until timestamptz;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, provider text not null, identity_data jsonb not null);
create table if not exists auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);
create table if not exists auth.refresh_tokens (id bigserial primary key, user_id varchar(255), session_id uuid references auth.sessions(id) on delete cascade, token text);
alter table public.profiles add column if not exists province text;
alter table public.profiles add column if not exists team text;
alter table public.profiles add column if not exists position text;
alter table public.profiles add column if not exists birth_year integer;
alter table public.profiles add column if not exists onboarding_persona text;
alter table public.profiles add column if not exists onboarding_sport text;
alter table public.profiles add column if not exists onboarding_goal text;
create table if not exists public.tournaments (id uuid primary key default gen_random_uuid(), name text not null, organizer_id uuid references public.profiles(id));
create table if not exists public.team_members (id uuid primary key default gen_random_uuid(), athlete_id uuid references auth.users(id) on delete cascade, invited_by uuid references auth.users(id) on delete restrict);
