-- Sandbox only for SQL111. Never run on Staging or Production: it creates roles, schemas, tables
-- and rows. In an empty local Postgres 16 or 17 database:
--   psql -d <db> -f sql/checks/111-sandbox-base.sql
--   psql -d <db> -f sql/checks/111-sandbox-test.sql      (before SQL111: 4 of 7 not true)
--   psql -d <db> -f sql/111-account-deletion-close-v1.sql
--   psql -d <db> -f sql/checks/111-sandbox-test.sql      (after: 7 of 7 true)
-- The parts of Supabase SQL111 touches: auth.uid(), profiles and athlete_profiles, is_admin(),
-- the audit log of sql/35 and account_deletion_requests as sql/data-deletion-v1.sql made it.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
grant usage on schema auth, public to anon, authenticated;
create table auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, role text not null default 'user', full_name text, email text);
create table public.athlete_profiles (user_id uuid primary key references auth.users(id) on delete cascade, display_name text);
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
grant execute on function public.is_admin() to authenticated;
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

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc, id desc);
create index if not exists admin_audit_logs_action_created_idx
  on public.admin_audit_logs (action, created_at desc, id desc);
create index if not exists admin_audit_logs_target_created_idx
  on public.admin_audit_logs (target_type, created_at desc, id desc);
create index if not exists admin_audit_logs_actor_created_idx
  on public.admin_audit_logs (actor_id, created_at desc, id desc);

alter table public.admin_audit_logs enable row level security;

drop policy if exists "admin_audit_logs_admin_select" on public.admin_audit_logs;
create policy "admin_audit_logs_admin_select"
on public.admin_audit_logs for select to authenticated
using ((select public.is_admin()));

revoke all on table public.admin_audit_logs from public, anon, authenticated, service_role;
grant select on table public.admin_audit_logs to authenticated;

create or replace function audit.write_admin_event(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_summary text,
  p_before_data jsonb default null,
  p_after_data jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_label text;
  v_id uuid;
begin
  if v_actor_id is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  if p_action is null or p_action !~ '^[a-z][a-z0-9_.]{2,79}$'
    or p_target_type is null or p_target_type !~ '^[a-z][a-z0-9_]{1,49}$'
    or p_summary is null or char_length(btrim(p_summary)) not between 1 and 240
    or (p_target_id is not null and char_length(p_target_id) not between 1 and 160)
    or (p_before_data is not null and jsonb_typeof(p_before_data) <> 'object')
    or (p_after_data is not null and jsonb_typeof(p_after_data) <> 'object')
    or pg_column_size(coalesce(p_before_data, '{}'::jsonb)) > 16384
    or pg_column_size(coalesce(p_after_data, '{}'::jsonb)) > 16384 then
    raise exception 'INVALID_AUDIT_EVENT' using errcode = '22023';
  end if;

  select coalesce(nullif(ap.display_name, ''), nullif(p.full_name, ''), 'Admin ' || left(v_actor_id::text, 8))
  into v_actor_label
  from public.profiles p
  left join public.athlete_profiles ap on ap.user_id = p.id
  where p.id = v_actor_id;

  insert into public.admin_audit_logs (
    actor_id, actor_label, action, target_type, target_id, summary, before_data, after_data
  ) values (
    v_actor_id, coalesce(v_actor_label, 'Admin ' || left(v_actor_id::text, 8)),
    p_action, p_target_type, p_target_id, btrim(p_summary), p_before_data, p_after_data
  ) returning id into v_id;

  return v_id;
end;
$$;

revoke all on function audit.write_admin_event(text, text, text, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;

create table if not exists public.account_deletion_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  unique (user_id)
);

create index if not exists account_deletion_requests_open_idx
  on public.account_deletion_requests (requested_at desc)
  where completed_at is null;

alter table public.account_deletion_requests enable row level security;

drop policy if exists "deletion_requests_owner_or_admin_select" on public.account_deletion_requests;
create policy "deletion_requests_owner_or_admin_select"
on public.account_deletion_requests for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "deletion_requests_admin_update" on public.account_deletion_requests;
create policy "deletion_requests_admin_update"
on public.account_deletion_requests for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));
grant select, insert, update, delete on public.account_deletion_requests to authenticated;
grant select on public.admin_audit_logs to authenticated;
