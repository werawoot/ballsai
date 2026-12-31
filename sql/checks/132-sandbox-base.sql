-- Sandbox only for SQL132. NEVER run on Staging or Production. Loaded by sql/checks/132-sandbox-test.mjs into an empty local
-- database whose name starts with d1. Short stand-ins for what Supabase and earlier files provide.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r || ' nologin'; end if;
  end loop;
end $$;
create schema auth;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
create table profiles(id uuid primary key, role text);
create function public.is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
create function public.is_organizer() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and role in ('organizer','admin'))$$;
create table tournaments(id uuid primary key default gen_random_uuid(), organizer_id uuid, name text, status text default 'open');
create table teams(id uuid primary key default gen_random_uuid(), tournament_id uuid references tournaments(id), name text, status text default 'pending', created_by uuid);
create table team_members(id uuid primary key default gen_random_uuid(), team_id uuid, athlete_id uuid, status text);
create table athlete_profiles(user_id uuid, sport text, display_name text, province text, position text, is_public boolean);
create table player_ranks(id uuid primary key default gen_random_uuid(), player_id uuid, player_name text, team text, province text, position text, sport text, season text, ovr int, pts int, pac int, sho int, pas int, dri int, def int, rank_change int);
create unique index player_ranks_player_sport_season_idx on player_ranks(player_id,sport,season) where player_id is not null;
create table athlete_progress(athlete_id uuid, xp_total int, current_level smallint, updated_at timestamptz);
create table athlete_xp_events(athlete_id uuid, xp_amount int);
create table athlete_badges(athlete_id uuid, badge_key text);
create table athlete_achievements(athlete_id uuid, identity_badge_key text);
create table notifications(user_id uuid, notification_type text, title text, body text, href text, source_key text unique);
create function create_notification(uuid,text,text,text,text,text) returns void language sql security definer as $$insert into public.notifications values ($1,$2,$3,$4,$5,$6) on conflict do nothing$$;
