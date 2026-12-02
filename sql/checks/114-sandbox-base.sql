-- Sandbox only for SQL114. After the SQL113 chain (sql/checks/113-sandbox-base.sql, then
-- sql/113-admin-find-accounts-v1.sql), make profiles.created_at what it is on both projects:
--   psql -d <db> -f sql/checks/114-sandbox-base.sql
--   psql -d <db> -f sql/checks/113-sandbox-test.sql      (before SQL114: the searches that find rows fail)
--   psql -d <db> -f sql/114-admin-find-accounts-created-at-v1.sql
--   psql -d <db> -f sql/checks/113-sandbox-test.sql      (after: 9 of 9 true)
alter table public.profiles alter column created_at type timestamp without time zone;
