-- Sandbox only for SQL116. Never run on Staging or Production: it creates tables.
-- After sql/checks/111-sandbox-base.sql (auth, profiles, is_admin):
--   psql -d <db> -f sql/checks/116-sandbox-base.sql
--   psql -d <db> -f sql/checks/116-sandbox-test.sql      (before SQL116: 3 of 5 not true)
--   psql -d <db> -f sql/116-admin-tournament-counts-v1.sql
--   psql -d <db> -f sql/checks/116-sandbox-test.sql      (after: 5 of 5 true)
-- tournaments, teams and payments with the columns SQL116 reads.
create table if not exists public.tournaments (id uuid primary key default gen_random_uuid(), name text not null default 'T');
create table if not exists public.teams (id uuid primary key default gen_random_uuid(), tournament_id uuid references public.tournaments(id), status text not null);
create table if not exists public.payments (id uuid primary key default gen_random_uuid(), team_id uuid references public.teams(id), tournament_id uuid references public.tournaments(id), status text not null, created_at timestamptz not null default now(), rejected_at timestamptz);
create index if not exists teams_tournament_id_idx on public.teams (tournament_id);
create index if not exists payments_tournament_id_idx on public.payments (tournament_id);
create index if not exists payments_team_id_idx on public.payments (team_id);
