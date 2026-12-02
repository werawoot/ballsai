-- Sandbox only for SQL115. After the SQL114 chain (SQL113 base and file, sql/checks/114-sandbox-base.sql,
-- SQL114):
--   psql -d <db> -f sql/checks/115-sandbox-base.sql
--   psql -d <db> -f sql/checks/115-sandbox-test.sql      (before SQL115: 4 of 6 not true)
--   psql -d <db> -f sql/115-admin-find-accounts-review-v1.sql
--   psql -d <db> -f sql/checks/115-sandbox-test.sql      (after: 6 of 6 true)
-- The athlete_profiles columns SQL115 reads: birth_date and guardian_consent_at.
alter table public.athlete_profiles add column if not exists birth_date date;
alter table public.athlete_profiles add column if not exists guardian_consent_at timestamptz;
