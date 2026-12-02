-- Sandbox only for SQL112. Never run on Staging or Production: it creates tables and schemas.
-- After the SQL111 chain (sql/checks/111-sandbox-base.sql, then sql/111-account-deletion-close-v1.sql):
--   psql -d <db> -f sql/checks/112-sandbox-base.sql
--   psql -d <db> -f sql/checks/112-sandbox-test.sql      (before SQL112: 5 of 6 not true)
--   psql -d <db> -f sql/112-account-deletion-close-checks-v1.sql
--   psql -d <db> -f sql/checks/112-sandbox-test.sql      (after: 6 of 6 true)
-- The parts SQL112 reads: profiles.phone, run_logs and run_goals (SQL108), storage.objects.
alter table public.profiles add column if not exists phone text;
create table if not exists public.run_logs (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);
create table if not exists public.run_goals (user_id uuid primary key references auth.users(id) on delete cascade);
create schema if not exists storage;
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null, owner uuid);
create index if not exists objects_bucket_name_idx on storage.objects (bucket_id, name);
