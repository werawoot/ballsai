-- Sandbox only for SQL120. Never run on Staging or Production: it creates tables and functions.
-- After the SQL119 chain (sql/checks/119-sandbox-base.sql lists it, then sql/119-account-removal-v1.sql):
--   psql -d <db> -f sql/checks/120-sandbox-base.sql
--   psql -d <db> -f sql/checks/120-sandbox-test.sql      (before SQL120: most checks not true)
--   psql -d <db> -f sql/120-admin-user-control-v1.sql
--   psql -d <db> -f sql/checks/120-sandbox-test.sql      (after: all true)
-- The parts SQL120 touches besides the SQL119 base, as Staging has them (read 4 Dec 2026):
-- profiles.created_at (timestamp without time zone), athlete_profiles' public and consent columns
-- with the consent trigger, organizer_requests (sql/89), notifications and create_notification
-- (sql/17, sql/42, sql/89's type list), the SQL77 guard, admin_find_accounts (SQL115, a stub) and player_ranks.
alter table public.profiles add column if not exists created_at timestamp without time zone not null default (now() at time zone 'UTC');
alter table public.athlete_profiles add column if not exists is_public boolean not null default false;
alter table public.athlete_profiles add column if not exists birth_date date;
alter table public.athlete_profiles add column if not exists guardian_consent_at timestamptz;
alter table public.athlete_profiles add column if not exists updated_at timestamptz;
alter table public.organizer_requests add column if not exists status text not null default 'pending';
alter table public.organizer_requests add column if not exists decided_by uuid;
alter table public.organizer_requests add column if not exists decided_at timestamptz;
alter table public.organizer_requests add column if not exists decision_reason text;
alter table public.organizer_requests add column if not exists created_at timestamptz not null default now();
alter table public.notifications add column if not exists notification_type text not null default 'team_status';
alter table public.notifications add column if not exists title text not null default '';
alter table public.notifications add column if not exists body text not null default '';
alter table public.notifications add column if not exists href text;
alter table public.notifications add column if not exists source_key text unique;
alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (notification_type in (
  'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
  'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
  'organizer_request', 'organizer_decision', 'tournament_closed'));
create or replace function public.create_notification(p_user_id uuid, p_type text, p_title text, p_body text, p_href text, p_source_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then return; end if;
  insert into public.notifications (user_id, notification_type, title, body, href, source_key)
  values (p_user_id, p_type, p_title, coalesce(p_body, ''), p_href, p_source_key)
  on conflict (source_key) do nothing;
end;
$$;
revoke all on function public.create_notification(uuid, text, text, text, text, text) from public, anon, authenticated;
create or replace function public.admin_find_accounts(p_query text, p_after uuid default null, p_limit integer default 25)
returns table (id uuid) language sql as $$ select null::uuid where false $$;
grant select, update on public.athlete_profiles to authenticated;
grant select, update on public.profiles to authenticated;
-- player_ranks as supabase-rls.sql leaves it: anyone may read every row.
create table if not exists public.player_ranks (id uuid primary key default gen_random_uuid(), player_id uuid, player_name text, pts integer);
alter table public.player_ranks enable row level security;
drop policy if exists "player_ranks_select_public" on public.player_ranks;
create policy "player_ranks_select_public" on public.player_ranks for select to anon, authenticated using (true);
grant select on public.player_ranks to anon, authenticated;
