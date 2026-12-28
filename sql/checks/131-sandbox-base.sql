-- Sandbox only for SQL131. NEVER run on Staging or Production: it creates roles, schemas, tables and rows. The policies are
-- Production's on the 19 tables SQL131 changes, read on 28 Dec 2026 (hivedzrwrrcnjrlirhtv); the tables have only the columns
-- those policies read. For Staging's, which differ, run 131-sandbox-staging.sql after this file. In an empty local database named d131:
--   psql -d d131 -f sql/checks/131-sandbox-base.sql
--   psql -d d131 -v file=/path/to/sql/131-policies-ask-once-v1.sql -v down=/path/to/sql/131-policies-ask-once-down.sql -f sql/checks/131-sandbox-test.sql
-- and for the time it takes with 100,000 people: sql/checks/131-sandbox-speed.sql, before and after the main file.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$; do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth; create schema extensions;
-- As Supabase has it: the claim is read from the request on every call.
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create table public.profiles (id uuid primary key, role text, full_name text);
create table public.organizations (id uuid primary key, name text);
create table public.organization_members (id uuid primary key default gen_random_uuid(), organization_id uuid, user_id uuid, status text, unique (organization_id, user_id));
create table public.organization_teams (id uuid primary key default gen_random_uuid(), organization_id uuid, team_id uuid);
create table public.tournaments (id uuid primary key, organizer_id uuid, status text);
create table public.teams (id uuid primary key, tournament_id uuid, created_by uuid, status text);
create table public.team_members (id uuid primary key default gen_random_uuid(), team_id uuid, athlete_id uuid, invited_by uuid, status text);
create table public.payments (id uuid primary key default gen_random_uuid(), team_id uuid, tournament_id uuid, user_id uuid, status text);
create table public.match_results (id uuid primary key, tournament_id uuid);
create table public.match_player_performances (id uuid primary key default gen_random_uuid(), match_result_id uuid);
create table public.player_ranks (id uuid primary key default gen_random_uuid(), player_id uuid, hidden_by_admin boolean not null default false);
create table public.player_ratings (id uuid primary key default gen_random_uuid(), player_id uuid);
create table public.rating_events (id uuid primary key default gen_random_uuid(), player_id uuid);
create table public.bds_wallets (id uuid primary key default gen_random_uuid(), user_id uuid);
create table public.bds_transactions (id uuid primary key default gen_random_uuid(), user_id uuid);
create table public.verification_evidence (id uuid primary key default gen_random_uuid(), submitted_by uuid);
create table public.data_disputes (id uuid primary key default gen_random_uuid(), opened_by uuid);
create table public.data_anomaly_flags (id uuid primary key default gen_random_uuid(), note text);
create table public.venue_profiles (id uuid primary key, owner_id uuid, is_published boolean);
create table public.venue_photos (id uuid primary key default gen_random_uuid(), venue_id uuid, moderation_status text);
-- The indexes the policies and the app's lists use on Production.
create index on public.organization_members (user_id, status);
create index on public.tournaments (organizer_id);
create index on public.teams (tournament_id); create index on public.teams (created_by);
create index on public.team_members (team_id, status); create index on public.team_members (athlete_id, status); create index on public.team_members (invited_by);
create index on public.payments (tournament_id); create index on public.payments (user_id); create index on public.payments (team_id);
create index on public.match_results (tournament_id); create index on public.match_player_performances (match_result_id);
create index on public.venue_photos (venue_id);
-- As Production has them.
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create function public.is_organizer() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('organizer', 'admin')) $$;
create function public.is_organization_member(p_organization_id uuid) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.organization_members where organization_id = p_organization_id and user_id = auth.uid() and status = 'accepted') $$;
create function public.is_team_assistant(p_team_id uuid) returns boolean language sql stable security definer set search_path = public as $$ select false $$;
grant usage on schema auth, public to anon, authenticated;
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' loop
  execute format('alter table public.%I enable row level security', t); execute format('grant select, insert, update, delete on public.%I to authenticated', t); execute format('grant select on public.%I to anon', t); end loop; end $$;
create policy venue_profiles_read on public.venue_profiles for select to anon, authenticated using (true);
create policy "bds_transaction_owner_or_admin" on public.bds_transactions for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR public.is_admin()));
create policy "bds_wallet_owner_or_admin" on public.bds_wallets for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR public.is_admin()));
create policy "data_anomaly_admin_only" on public.data_anomaly_flags for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "data_disputes_owner_or_admin" on public.data_disputes for select to authenticated using (((opened_by = ( SELECT auth.uid() AS uid)) OR public.is_admin()));
create policy "match_player_performances_organizer_write" on public.match_player_performances for all to authenticated using ((public.is_admin() OR (EXISTS ( SELECT 1 FROM (public.match_results mr JOIN public.tournaments tr ON ((tr.id = mr.tournament_id))) WHERE ((mr.id = match_player_performances.match_result_id) AND (tr.organizer_id = auth.uid())))))) with check ((public.is_admin() OR (EXISTS ( SELECT 1 FROM (public.match_results mr JOIN public.tournaments tr ON ((tr.id = mr.tournament_id))) WHERE ((mr.id = match_player_performances.match_result_id) AND (tr.organizer_id = auth.uid()))))));
create policy "match_player_performances_select_public" on public.match_player_performances for select to anon,authenticated using (true);
create policy "match_results_organizer_write" on public.match_results for all to authenticated using ((public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = match_results.tournament_id) AND (tr.organizer_id = auth.uid())))))) with check ((public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = match_results.tournament_id) AND (tr.organizer_id = auth.uid()))))));
create policy "match_results_select_public" on public.match_results for select to anon,authenticated using (true);
create policy "organization_members_participants_select" on public.organization_members for select to authenticated using (((user_id = auth.uid()) OR public.is_organization_member(organization_id) OR public.is_admin()));
create policy "organization_teams_members_select" on public.organization_teams for select to authenticated using ((public.is_organization_member(organization_id) OR public.is_admin()));
create policy "organizations_members_select" on public.organizations for select to authenticated using ((public.is_organization_member(id) OR public.is_admin()));
create policy "payments_insert_owner_for_own_team" on public.payments for insert to authenticated with check (((user_id = auth.uid()) AND (status = 'pending'::text) AND (EXISTS ( SELECT 1 FROM (public.teams t JOIN public.tournaments tr ON ((tr.id = t.tournament_id))) WHERE ((t.id = payments.team_id) AND (t.created_by = auth.uid()) AND (tr.status = 'open'::text) AND (t.tournament_id = payments.tournament_id))))));
create policy "payments_select_owner_organizer_admin" on public.payments for select to authenticated using (((user_id = auth.uid()) OR public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = payments.tournament_id) AND (tr.organizer_id = auth.uid()))))));
create policy "payments_update_organizer" on public.payments for update to authenticated using ((EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = payments.tournament_id) AND (tr.organizer_id = auth.uid()))))) with check ((EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = payments.tournament_id) AND (tr.organizer_id = auth.uid())))));
create policy "Admin can manage ranks" on public.player_ranks for all to public using ((EXISTS ( SELECT 1 FROM public.profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "player_ranks_select_public" on public.player_ranks for select to anon,authenticated using (((NOT hidden_by_admin) OR (player_id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));
create policy "player_ratings_admin_write" on public.player_ratings for all to authenticated using (public.is_organizer()) with check (public.is_organizer());
create policy "player_ratings_select_public" on public.player_ratings for select to anon,authenticated using (true);
create policy "Users can view own profile" on public.profiles for select to public using ((auth.uid() = id));
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((id = ( SELECT auth.uid() AS uid)));
create policy "profiles_select_own_admin_organizer" on public.profiles for select to authenticated using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin) OR (EXISTS ( SELECT 1 FROM (public.teams t JOIN public.tournaments tr ON ((tr.id = t.tournament_id))) WHERE ((t.created_by = profiles.id) AND (tr.organizer_id = ( SELECT auth.uid() AS uid)))))));
create policy "profiles_update_own_or_admin" on public.profiles for update to authenticated using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin))) with check (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));
create policy "rating_events_admin_write" on public.rating_events for all to authenticated using (public.is_organizer()) with check (public.is_organizer());
create policy "rating_events_select_public" on public.rating_events for select to anon,authenticated using (true);
create policy "team_members_select_owner_or_member" on public.team_members for select to authenticated using (((athlete_id = ( SELECT auth.uid() AS uid)) OR (invited_by = ( SELECT auth.uid() AS uid)) OR public.is_admin() OR (EXISTS ( SELECT 1 FROM (public.teams t JOIN public.tournaments tr ON ((tr.id = t.tournament_id))) WHERE ((t.id = team_members.team_id) AND (tr.organizer_id = ( SELECT auth.uid() AS uid)))))));
create policy "team_members_select_staff" on public.team_members for select to authenticated using (( SELECT public.is_team_assistant(team_members.team_id) AS is_team_assistant));
create policy "team_members_update_member_or_owner" on public.team_members for update to authenticated using (((athlete_id = ( SELECT auth.uid() AS uid)) OR (invited_by = ( SELECT auth.uid() AS uid)) OR public.is_admin() OR (EXISTS ( SELECT 1 FROM (public.teams t JOIN public.tournaments tr ON ((tr.id = t.tournament_id))) WHERE ((t.id = team_members.team_id) AND (tr.organizer_id = ( SELECT auth.uid() AS uid))))))) with check (((athlete_id = ( SELECT auth.uid() AS uid)) OR (invited_by = ( SELECT auth.uid() AS uid)) OR public.is_admin() OR (EXISTS ( SELECT 1 FROM (public.teams t JOIN public.tournaments tr ON ((tr.id = t.tournament_id))) WHERE ((t.id = team_members.team_id) AND (tr.organizer_id = ( SELECT auth.uid() AS uid)))))));
create policy "teams_insert_creator_for_open_tournament" on public.teams for insert to authenticated with check (((created_by = auth.uid()) AND (status = 'pending'::text) AND (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = teams.tournament_id) AND (tr.status = 'open'::text))))));
create policy "teams_select_owner_organizer_admin" on public.teams for select to authenticated using (((created_by = auth.uid()) OR public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = teams.tournament_id) AND (tr.organizer_id = auth.uid()))))));
create policy "teams_update_organizer_admin" on public.teams for update to authenticated using ((public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = teams.tournament_id) AND (tr.organizer_id = auth.uid())))))) with check ((public.is_admin() OR (EXISTS ( SELECT 1 FROM public.tournaments tr WHERE ((tr.id = teams.tournament_id) AND (tr.organizer_id = auth.uid()))))));
create policy "tournaments_insert_organizer" on public.tournaments for insert to authenticated with check (((organizer_id = ( SELECT auth.uid() AS uid)) AND ((status = 'draft'::text) OR ( SELECT public.is_organizer() AS is_organizer))));
create policy "tournaments_select_public" on public.tournaments for select to anon,authenticated using (((status <> 'draft'::text) OR (organizer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));
create policy "tournaments_update_owner_or_admin" on public.tournaments for update to authenticated using (((organizer_id = auth.uid()) OR public.is_admin())) with check (((organizer_id = auth.uid()) OR public.is_admin()));
create policy "venue_photos_select_visible_or_owner_or_admin" on public.venue_photos for select to anon,authenticated using ((public.is_admin() OR (EXISTS ( SELECT 1 FROM public.venue_profiles v WHERE ((v.id = venue_photos.venue_id) AND (v.owner_id = ( SELECT auth.uid() AS uid))))) OR (EXISTS ( SELECT 1 FROM public.venue_profiles v WHERE ((v.id = venue_photos.venue_id) AND v.is_published AND (venue_photos.moderation_status = 'visible'::text))))));
create policy "verification_evidence_owner_or_admin" on public.verification_evidence for select to authenticated using (((submitted_by = ( SELECT auth.uid() AS uid)) OR public.is_admin()));
