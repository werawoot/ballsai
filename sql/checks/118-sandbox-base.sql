-- Sandbox only for SQL118. Never run on Staging or Production: it creates tables and functions.
-- In an empty local Postgres 16 or 17 database, run the SQL110 chain (sql/checks/110-sandbox-base.sql
-- lists it, then sql/110-payment-rejected-notification-v1.sql), then:
--   psql -d <db> -f sql/checks/118-sandbox-base.sql
--   psql -d <db> -f sql/checks/118-sandbox-test.sql      (before SQL118: 5 of 10 not true)
--   psql -d <db> -f sql/118-admin-slip-review-v1.sql
--   psql -d <db> -f sql/checks/118-sandbox-test.sql      (after: 10 of 10 true)
-- The audit log of sql/35 as both projects have it (its table, indexes, policy and writer), and the
-- profile columns its writer reads. sql/35 itself needs tables this chain does not build.
alter table public.profiles add column if not exists full_name text;
create table if not exists public.athlete_profiles (user_id uuid primary key, display_name text);
create schema if not exists audit;
revoke all on schema audit from public, anon, authenticated, service_role;
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  actor_label text not null check (char_length(actor_label) between 1 and 120),
  actor_role text not null default 'admin' check (actor_role = 'admin'),
  action text not null check (action ~ '^[a-z][a-z0-9_.]{2,79}$'),
  target_type text not null check (target_type ~ '^[a-z][a-z0-9_]{1,49}$'),
  target_id text check (target_id is null or char_length(target_id) between 1 and 160),
  summary text not null check (char_length(summary) between 1 and 240),
  before_data jsonb check (before_data is null or jsonb_typeof(before_data) = 'object'),
  after_data jsonb check (after_data is null or jsonb_typeof(after_data) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from public, anon, authenticated, service_role;
create or replace function audit.write_admin_event(p_action text, p_target_type text, p_target_id text, p_summary text, p_before_data jsonb default null, p_after_data jsonb default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor_id uuid := auth.uid(); v_actor_label text; v_id uuid;
begin
  if v_actor_id is null or not public.is_admin() then raise exception 'ADMIN_REQUIRED' using errcode = '42501'; end if;
  if p_action is null or p_action !~ '^[a-z][a-z0-9_.]{2,79}$'
    or p_target_type is null or p_target_type !~ '^[a-z][a-z0-9_]{1,49}$'
    or p_summary is null or char_length(btrim(p_summary)) not between 1 and 240
    or (p_target_id is not null and char_length(p_target_id) not between 1 and 160)
    or (p_before_data is not null and jsonb_typeof(p_before_data) <> 'object')
    or (p_after_data is not null and jsonb_typeof(p_after_data) <> 'object') then
    raise exception 'INVALID_AUDIT_EVENT' using errcode = '22023';
  end if;
  select coalesce(nullif(ap.display_name, ''), nullif(p.full_name, ''), 'Admin ' || left(v_actor_id::text, 8)) into v_actor_label
  from public.profiles p left join public.athlete_profiles ap on ap.user_id = p.id where p.id = v_actor_id;
  insert into public.admin_audit_logs (actor_id, actor_label, action, target_type, target_id, summary, before_data, after_data)
  values (v_actor_id, coalesce(v_actor_label, 'Admin ' || left(v_actor_id::text, 8)), p_action, p_target_type, p_target_id, btrim(p_summary), p_before_data, p_after_data)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function audit.write_admin_event(text, text, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;
