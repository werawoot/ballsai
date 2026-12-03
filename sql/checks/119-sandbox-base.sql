-- Sandbox only for SQL119. Never run on Staging or Production: it creates tables and schemas.
-- After the SQL112 chain (sql/checks/111-sandbox-base.sql, sql/111-account-deletion-close-v1.sql,
-- sql/checks/112-sandbox-base.sql, sql/112-account-deletion-close-checks-v1.sql):
--   psql -d <db> -f sql/checks/119-sandbox-base.sql
--   psql -d <db> -f sql/checks/119-sandbox-test.sql      (before SQL119: 9 of 14 not true)
--   psql -d <db> -f sql/119-account-removal-v1.sql
--   psql -d <db> -f sql/checks/119-sandbox-test.sql      (after: 14 of 14 true)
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
-- Review of SQL119 (3 Dec 2026): what a delete would take with it from other people (cascades read on
-- Production: venue_profiles.owner_id, sponsor_profiles.owner_id, coach_skill_assessments.coach_id,
-- match_result_submissions.requested_by), the person's own rows a lock must clear, the other sign-in
-- columns and tables of auth.
alter table auth.users add column if not exists email_change text default '';
alter table auth.users add column if not exists phone_change text default '';
alter table auth.users add column if not exists confirmation_token text default '';
alter table auth.users add column if not exists recovery_token text default '';
alter table auth.users add column if not exists email_change_token_new text default '';
alter table auth.users add column if not exists email_change_token_current text default '';
alter table auth.users add column if not exists phone_change_token text default '';
alter table auth.users add column if not exists reauthentication_token text default '';
alter table auth.users add column if not exists raw_app_meta_data jsonb;
create table if not exists auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);
create table if not exists auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, relates_to text);
create table if not exists public.venue_profiles (id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade, name text);
create table if not exists public.sponsor_profiles (id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade);
create table if not exists public.coach_skill_assessments (id uuid primary key default gen_random_uuid(), coach_id uuid references auth.users(id) on delete cascade, athlete_id uuid references auth.users(id) on delete cascade);
create table if not exists public.match_result_submissions (id uuid primary key default gen_random_uuid(), requested_by uuid references auth.users(id) on delete cascade);
create table if not exists public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);
create table if not exists public.guardian_links (id uuid primary key default gen_random_uuid(), guardian_id uuid references auth.users(id) on delete cascade, athlete_id uuid);
create table if not exists public.team_announcement_recipients (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade);
create table if not exists public.scout_shortlists (id uuid primary key default gen_random_uuid(), scout_id uuid references public.profiles(id) on delete cascade);
create table if not exists public.organization_members (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade);
create table if not exists public.team_staff (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade);
create table if not exists public.coach_athlete_notes (id uuid primary key default gen_random_uuid(), coach_id uuid references auth.users(id) on delete cascade);
create table if not exists public.organizer_requests (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade);
-- The tables whose references SQL119 indexes, and an append-only log like verification_events
-- (sql/31, sql/47): its actor is set null by a delete, and its trigger refuses any update (42501).
create table if not exists public.payments (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id));
alter table public.organization_members add column if not exists invited_by uuid references public.profiles(id) on delete restrict;
create table if not exists public.coach_attestations (id uuid primary key default gen_random_uuid(), coach_id uuid references auth.users(id) on delete restrict);
create table if not exists public.coach_verified_fields (id uuid primary key default gen_random_uuid(), coach_id uuid references auth.users(id) on delete restrict);
create table if not exists public.match_plans (id uuid primary key default gen_random_uuid(), created_by uuid references auth.users(id) on delete restrict);
create table if not exists public.venue_photos (id uuid primary key default gen_random_uuid(), uploaded_by uuid references public.profiles(id) on delete restrict);
create table if not exists public.verification_evidence (id uuid primary key default gen_random_uuid(), submitted_by uuid references auth.users(id) on delete restrict);
create table if not exists public.venue_booking_coordination (id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id), resolved_by uuid references public.profiles(id));
create table if not exists public.verification_events (id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null);
create or replace function public.verification_events_append_only() returns trigger language plpgsql as $$
begin raise exception 'verification history is append-only' using errcode = '42501'; end $$;
drop trigger if exists verification_events_append_only on public.verification_events;
create trigger verification_events_append_only before update or delete on public.verification_events for each row execute function public.verification_events_append_only();
