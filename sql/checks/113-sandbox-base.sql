-- Sandbox only for SQL113. Never run on Staging or Production: it creates tables.
-- After sql/checks/111-sandbox-base.sql (auth, profiles, athlete_profiles, is_admin, the audit log,
-- account_deletion_requests):
--   psql -d <db> -f sql/checks/113-sandbox-base.sql
--   psql -d <db> -f sql/checks/113-sandbox-test.sql      (before SQL113: 7 of 9 not true)
--   psql -d <db> -f sql/113-admin-find-accounts-v1.sql
--   psql -d <db> -f sql/checks/113-sandbox-test.sql      (after: 9 of 9 true)
-- The parts SQL113 reads besides the SQL111 base: profiles.created_at, athlete_profiles.is_public,
-- organizer_requests (sql/89).
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.athlete_profiles add column if not exists is_public boolean not null default false;
create table if not exists public.organizer_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);
