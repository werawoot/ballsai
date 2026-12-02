-- Sandbox only for SQL117. After the SQL116 chain (sql/checks/116-sandbox-base.sql, SQL116):
--   psql -d <db> -f sql/checks/117-sandbox-base.sql
--   psql -d <db> -f sql/checks/117-sandbox-test.sql      (before SQL117: 4 of 7 not true)
--   psql -d <db> -f sql/117-admin-stuck-teams-v1.sql
--   psql -d <db> -f sql/checks/117-sandbox-test.sql      (after: 7 of 7 true)
-- The columns SQL117 reads besides SQL116's: names, creators, dates, the slip amount and reason.
alter table public.tournaments add column if not exists organizer_id uuid;
alter table public.teams add column if not exists name text not null default 'Team';
alter table public.teams add column if not exists created_by uuid;
alter table public.teams add column if not exists created_at timestamp without time zone not null default now();
alter table public.payments add column if not exists amount integer;
alter table public.payments add column if not exists rejection_reason text;
