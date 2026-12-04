-- 120-admin-user-control-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL77 (profiles_guard_privileged_columns), SQL89 (organizer_requests, the notification
-- types), SQL111 (account_deletion_requests), SQL115 (admin_find_accounts), sql/35
-- (audit.write_admin_event) and create_notification (sql/17, sql/42).
-- Precheck: sql/120-admin-user-control-precheck.sql.
-- Postcheck: sql/120-admin-user-control-postcheck.sql.
-- Rollback: sql/120-admin-user-control-down.sql.
--
-- Why (owner, 4 Dec 2026: "หน้า admin ไม่เห็นจะควบคุม user ได้เลย"; then chose all four):
--   /admin/users could only search. An admin now also:
--   1. Lists every account, newest first, a page at a time, by role or by "suspended" /
--      "hidden" / "organizer request waiting". Emails stay masked and every account shown is written to the audit log, as for
--      the search (SQL115).
--   2. Suspends an account until an admin lifts it (owner: "จนกว่าแอดมินปลด"): the person cannot
--      sign in, and their sessions and refresh tokens are removed, so the app signs them out at
--      their next page; an access token already issued keeps working against the API until it
--      expires (Supabase's JWT expiry, 1 hour by default). Nothing of theirs is deleted, and an organizer's
--      tournaments stay as they are (owner: "รายการคงอยู่"). Lifting it lets them sign in again.
--   3. Hides an athlete profile from the public, and the owner cannot publish it again until an
--      admin unhides it (owner: "ไม่ได้ จนแอดมินเปิดให้"). The owner sees why. Their rank rows leave
--      /ranking, /players and the home page too (player_ranks.hidden_by_admin); Hall of Fame entries,
--      official records an admin writes, stay. Unhiding does not
--      publish: the owner does that, through the same consent rules as before.
--   4. Makes an account an organizer directly (owner: "ผู้จัดเท่านั้น"); removing it stays
--      revoke_organizer_access (SQL89), which also closes their open tournaments. No page may make
--      an admin: that stays in the Supabase SQL editor.
--   Every action needs a reason (3 to 500 characters), never applies to the admin's own account
--   or to an admin account, writes one audit entry, and tells the person in the app where they
--   can still read it (not on suspension: they cannot sign in to read it).
-- And: a signed-in session can no longer make an account an admin or remove an admin (SQL77 let a
--   signed-in admin do both with a direct UPDATE), so the last admin cannot be removed from a page
--   either; the SQL editor still can. Every role change from a signed-in session is audited by a
--   trigger, a direct UPDATE included. Closing an admin's own deletion request (sql/119) therefore
--   needs the SQL editor when it would lock the account.
-- Scale (AGENTS.md, nationwide): the list reads one page through an index on
--   (created_at, id) or (role, created_at, id), never the whole table; a suspension is one row
--   in a table of suspended accounts only, a hide one row in a table of hidden profiles only.

begin;

do $$
begin
  if to_regprocedure('public.profiles_guard_privileged_columns()') is null then raise exception 'SQL120 needs SQL77'; end if;
  if to_regclass('public.organizer_requests') is null then raise exception 'SQL120 needs SQL89'; end if;
  if to_regclass('public.account_deletion_requests') is null then raise exception 'SQL120 needs SQL111'; end if;
  if to_regprocedure('public.admin_find_accounts(text,uuid,integer)') is null then raise exception 'SQL120 needs SQL115'; end if;
  if to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is null then raise exception 'SQL120 needs sql/35'; end if;
  if to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is null then raise exception 'SQL120 needs create_notification'; end if;
  if to_regclass('auth.sessions') is null or to_regclass('auth.refresh_tokens') is null then raise exception 'SQL120 needs the Supabase auth tables'; end if;
end;
$$;

-- 1. Storage ---------------------------------------------------------------------------------

create table if not exists public.account_suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  suspended_by uuid references auth.users(id) on delete set null,
  suspended_at timestamptz not null default now()
);
create index if not exists account_suspensions_suspended_by_idx on public.account_suspensions (suspended_by);
alter table public.account_suspensions enable row level security;
-- No policy: only the definer functions below read or write it.
revoke all on public.account_suspensions from public, anon, authenticated;

-- A hide is kept by account, not on the athlete row: deleting the profile and making a new one
-- does not lift it. The owner reads their own (to see why); admins read all.
create table if not exists public.athlete_profile_holds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  hidden_by uuid references auth.users(id) on delete set null,
  hidden_at timestamptz not null default now()
);
create index if not exists athlete_profile_holds_hidden_by_idx on public.athlete_profile_holds (hidden_by);
alter table public.athlete_profile_holds enable row level security;
revoke all on public.athlete_profile_holds from public, anon, authenticated;
grant select on public.athlete_profile_holds to authenticated;
drop policy if exists athlete_profile_holds_select_own_or_admin on public.athlete_profile_holds;
create policy athlete_profile_holds_select_own_or_admin on public.athlete_profile_holds
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- A hidden athlete leaves the public ranking as well: anyone may read player_ranks (supabase-rls),
-- and /ranking, /players and the home page read it directly. The owner and admins still see it.
-- A column with a constant default is added without rewriting the table.
alter table public.player_ranks add column if not exists hidden_by_admin boolean not null default false;
drop policy if exists "player_ranks_select_public" on public.player_ranks;
create policy "player_ranks_select_public"
on public.player_ranks
for select
to anon, authenticated
using (not hidden_by_admin or player_id = (select auth.uid()) or (select public.is_admin()));

create index if not exists profiles_created_at_id_idx on public.profiles (created_at desc, id desc);
create index if not exists profiles_role_created_at_id_idx on public.profiles (role, created_at desc, id desc);

-- The notice a person reads about their own account (hidden, unhidden, made an organizer,
-- suspension lifted). Added NOT VALID here (a short lock, no scan); the old rows are checked by the
-- VALIDATE after the commit at the end of this file, in its own transaction, which does not block
-- reads or writes while it scans.
alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check
  check (notification_type in (
    'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
    'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
    'organizer_request', 'organizer_decision', 'tournament_closed', 'account_notice'
  )) not valid;

-- 2. Guards ----------------------------------------------------------------------------------

-- While an admin's hide holds, the athlete cannot publish (a new profile included).
create or replace function public.athlete_profiles_guard_admin_hidden()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The SQL Editor, server jobs and admins.
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.is_public and exists (select 1 from public.athlete_profile_holds h where h.user_id = new.user_id) then
    raise exception 'PROFILE_HIDDEN_BY_ADMIN' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.athlete_profiles_guard_admin_hidden() from public, anon, authenticated;

drop trigger if exists athlete_profiles_guard_admin_hidden on public.athlete_profiles;
create trigger athlete_profiles_guard_admin_hidden
before insert or update on public.athlete_profiles
for each row execute function public.athlete_profiles_guard_admin_hidden();

-- SQL77 as it was, plus: no signed-in session makes an admin or removes the last one.
create or replace function public.profiles_guard_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_auth_email text;
begin
  -- The SQL Editor, server jobs and sign-up (handle_new_user).
  if v_user is null then
    return new;
  end if;

  -- An admin moves accounts between user and organizer only; making or removing an admin is
  -- the SQL editor's (owner: "ผู้จัดเท่านั้น"), so the last admin cannot be removed from a page either.
  if public.is_admin() then
    if (tg_op = 'INSERT' and new.role = 'admin')
       or (tg_op = 'UPDATE' and new.role is distinct from old.role and (new.role = 'admin' or old.role = 'admin')) then
      raise exception 'ADMIN_ROLE_SQL_ONLY' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.role, 'user') <> 'user' then
      raise exception 'ROLE_CHANGE_NOT_ALLOWED' using errcode = '42501';
    end if;
  elsif new.role is distinct from old.role then
    raise exception 'ROLE_CHANGE_NOT_ALLOWED' using errcode = '42501';
  end if;

  if new.email is not null
     and (tg_op = 'INSERT' or new.email is distinct from old.email) then
    select u.email into v_auth_email from auth.users u where u.id = new.id;
    if v_auth_email is null or lower(new.email) <> lower(v_auth_email) then
      raise exception 'EMAIL_CHANGE_NOT_ALLOWED' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public.profiles_guard_privileged_columns() from public, anon, authenticated;

-- Every role change made from a signed-in session leaves an audit entry, whichever way it was made
-- (these functions, sql/89's decisions, or an admin's direct UPDATE, which carries no reason).
create or replace function public.profiles_audit_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role then
    perform audit.write_admin_event('profile.role_changed', 'profile', new.id::text, 'Role changed',
      jsonb_build_object('role', old.role), jsonb_build_object('role', new.role));
  end if;
  return null;
end;
$$;
revoke all on function public.profiles_audit_role_change() from public, anon, authenticated;
drop trigger if exists profiles_audit_role_change on public.profiles;
create trigger profiles_audit_role_change
after update of role on public.profiles
for each row execute function public.profiles_audit_role_change();

-- 3. Reading ---------------------------------------------------------------------------------

-- One page of accounts, newest first. p_role: 'user' | 'organizer' | 'admin' | null (all).
-- p_state: 'suspended' | 'hidden' | 'requested' (an organizer request waiting) | null. The next page starts after (p_before_created, p_before_id).
create or replace function public.admin_list_accounts(
  p_role text default null,
  p_state text default null,
  p_before_created timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 25
)
returns table (
  id uuid,
  full_name text,
  display_name text,
  email_masked text,
  role text,
  created_at timestamptz,
  has_athlete_profile boolean,
  is_public boolean,
  organizer_request text,
  deletion_requested_at timestamptz,
  birth_date_set boolean,
  is_minor boolean,
  guardian_consent_recorded boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  -- The first page starts after "infinity", so every page uses the same index condition.
  v_before timestamp := coalesce(p_before_created at time zone 'UTC', 'infinity'::timestamp);
  v_before_id uuid := coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_ids uuid[];
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_role is not null and p_role not in ('user', 'organizer', 'admin') then
    raise exception 'LIST_INVALID' using errcode = '22023';
  end if;
  if p_state is not null and p_state not in ('suspended', 'hidden', 'requested') then
    raise exception 'LIST_INVALID' using errcode = '22023';
  end if;
  if (p_before_created is null) <> (p_before_id is null) then
    raise exception 'LIST_INVALID' using errcode = '22023';
  end if;

  if p_state = 'suspended' then
    -- Few rows: start from the suspensions, not from every account.
    select array_agg(x.id) into v_ids from (
      select p.id from public.account_suspensions s join public.profiles p on p.id = s.user_id
      where (p_role is null or p.role = p_role)
        and (p.created_at, p.id) < (v_before, v_before_id)
      order by p.created_at desc, p.id desc limit v_limit
    ) x;
  elsif p_state = 'hidden' then
    select array_agg(x.id) into v_ids from (
      select p.id from public.athlete_profile_holds h join public.profiles p on p.id = h.user_id
      where (p_role is null or p.role = p_role)
        and (p.created_at, p.id) < (v_before, v_before_id)
      order by p.created_at desc, p.id desc limit v_limit
    ) x;
  elsif p_state = 'requested' then
    -- Accounts with an organizer request still waiting (sql/89), the queue at /admin/organizers.
    select array_agg(x.id) into v_ids from (
      select p.id from public.organizer_requests r join public.profiles p on p.id = r.user_id
      where r.status = 'pending'
        and (p_role is null or p.role = p_role)
        and (p.created_at, p.id) < (v_before, v_before_id)
      order by p.created_at desc, p.id desc limit v_limit
    ) x;
  elsif p_role is not null then
    select array_agg(x.id) into v_ids from (
      select p.id from public.profiles p
      where p.role = p_role and (p.created_at, p.id) < (v_before, v_before_id)
      order by p.created_at desc, p.id desc limit v_limit
    ) x;
  else
    select array_agg(x.id) into v_ids from (
      select p.id from public.profiles p
      where (p.created_at, p.id) < (v_before, v_before_id)
      order by p.created_at desc, p.id desc limit v_limit
    ) x;
  end if;

  perform audit.write_admin_event(
    'account.list', 'profile', null, 'Admin listed accounts',
    null, jsonb_build_object('role', p_role, 'state', p_state, 'rows', coalesce(array_length(v_ids, 1), 0), 'account_ids', to_jsonb(coalesce(v_ids, '{}')))
  );

  return query
  select p.id,
         p.full_name,
         ap.display_name,
         case when p.email is null or position('@' in p.email) < 2 then null
              else left(p.email, 1) || '***' || substr(p.email, position('@' in p.email)) end,
         p.role,
         p.created_at at time zone 'UTC',
         ap.user_id is not null,
         coalesce(ap.is_public, false),
         (select r.status from public.organizer_requests r where r.user_id = p.id order by r.created_at desc limit 1),
         (select d.requested_at from public.account_deletion_requests d where d.user_id = p.id and d.completed_at is null),
         ap.birth_date is not null,
         coalesce(ap.birth_date > (current_date - interval '18 years')::date, false),
         ap.guardian_consent_at is not null
  from public.profiles p
  left join public.athlete_profiles ap on ap.user_id = p.id
  where p.id = any(coalesce(v_ids, '{}'))
  order by p.created_at desc, p.id desc;
end;
$$;
revoke all on function public.admin_list_accounts(text, text, timestamptz, uuid, integer) from public, anon, service_role;
grant execute on function public.admin_list_accounts(text, text, timestamptz, uuid, integer) to authenticated;

-- What an admin can do to accounts already on the page (search or list): at most 50 ids, the
-- ones the search or list just returned and audited.
create or replace function public.admin_account_controls(p_ids uuid[])
returns table (
  id uuid,
  suspended_at timestamptz,
  suspension_reason text,
  profile_hidden_at timestamptz,
  profile_hidden_reason text,
  account_closed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(array_length(p_ids, 1), 0) > 50 then
    raise exception 'LIST_INVALID' using errcode = '22023';
  end if;
  return query
  select p.id, s.suspended_at, s.reason, h.hidden_at, h.reason,
         exists (select 1 from public.account_deletion_requests d where d.user_id = p.id and d.completed_at is not null)
  from public.profiles p
  left join public.account_suspensions s on s.user_id = p.id
  left join public.athlete_profile_holds h on h.user_id = p.id
  where p.id = any(coalesce(p_ids, '{}'));
end;
$$;
revoke all on function public.admin_account_controls(uuid[]) from public, anon, service_role;
grant execute on function public.admin_account_controls(uuid[]) to authenticated;

-- 4. Acting ----------------------------------------------------------------------------------

-- The checks every action shares. Returns the target's role; locks its profile row so two
-- admins acting at once on one account take turns.
create or replace function public.admin_control_target(p_user_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'OWN_ACCOUNT' using errcode = '42501';
  end if;
  select p.role into v_role from public.profiles p where p.id = p_user_id for update;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_role = 'admin' then
    raise exception 'ADMIN_TARGET' using errcode = '42501';
  end if;
  if exists (select 1 from public.account_deletion_requests d where d.user_id = p_user_id and d.completed_at is not null) then
    raise exception 'ACCOUNT_CLOSED' using errcode = '55000';
  end if;
  return v_role;
end;
$$;
revoke all on function public.admin_control_target(uuid, text) from public, anon, authenticated, service_role;

create or replace function public.admin_suspend_account(p_user_id uuid, p_reason text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text := public.admin_control_target(p_user_id, p_reason);
  v_now timestamptz := now();
begin
  if exists (select 1 from public.account_suspensions s where s.user_id = p_user_id) then
    raise exception 'ALREADY_SUSPENDED' using errcode = 'P0001';
  end if;
  insert into public.account_suspensions (user_id, reason, suspended_by, suspended_at)
  values (p_user_id, v_reason, auth.uid(), v_now);
  -- The date SQL119 uses for a locked account; sign-in refuses it, and every session ends.
  update auth.users set banned_until = '2999-12-31 00:00:00+00' where id = p_user_id;
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  delete from auth.sessions where user_id = p_user_id;
  perform audit.write_admin_event('account.suspended', 'profile', p_user_id::text, 'Admin suspended an account',
    jsonb_build_object('role', v_role), jsonb_build_object('reason', v_reason, 'suspended_at', v_now));
  return v_now;
end;
$$;
revoke all on function public.admin_suspend_account(uuid, text) from public, anon, service_role;
grant execute on function public.admin_suspend_account(uuid, text) to authenticated;

create or replace function public.admin_unsuspend_account(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text := public.admin_control_target(p_user_id, p_reason);
  v_since timestamptz;
begin
  select s.suspended_at into v_since from public.account_suspensions s where s.user_id = p_user_id;
  if not found then
    raise exception 'NOT_SUSPENDED' using errcode = 'P0001';
  end if;
  delete from public.account_suspensions where user_id = p_user_id;
  update auth.users set banned_until = null where id = p_user_id;
  perform public.create_notification(p_user_id, 'account_notice', 'บัญชีของคุณใช้งานได้อีกครั้ง',
    left('ผู้ดูแลระบบยกเลิกการระงับบัญชีแล้ว · ' || v_reason, 500), '/profile', 'account_unsuspended:' || p_user_id::text || ':' || extract(epoch from now())::bigint::text);
  perform audit.write_admin_event('account.unsuspended', 'profile', p_user_id::text, 'Admin lifted a suspension',
    jsonb_build_object('role', v_role, 'suspended_at', v_since), jsonb_build_object('reason', v_reason));
end;
$$;
revoke all on function public.admin_unsuspend_account(uuid, text) from public, anon, service_role;
grant execute on function public.admin_unsuspend_account(uuid, text) to authenticated;

create or replace function public.admin_hide_athlete_profile(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text := public.admin_control_target(p_user_id, p_reason);
  v_public boolean;
begin
  select ap.is_public into v_public from public.athlete_profiles ap where ap.user_id = p_user_id for update;
  if not found then
    raise exception 'ATHLETE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.athlete_profile_holds h where h.user_id = p_user_id) then
    raise exception 'ALREADY_HIDDEN' using errcode = 'P0001';
  end if;
  insert into public.athlete_profile_holds (user_id, reason, hidden_by) values (p_user_id, v_reason, auth.uid());
  update public.athlete_profiles set is_public = false, updated_at = now() where user_id = p_user_id and is_public;
  -- The rank rows go too: /ranking, /players and the home page read player_ranks directly.
  update public.player_ranks set hidden_by_admin = true where player_id = p_user_id;
  perform public.create_notification(p_user_id, 'account_notice', 'โปรไฟล์นักกีฬาของคุณถูกซ่อนจากสาธารณะ',
    left('ผู้ดูแลระบบซ่อนโปรไฟล์ของคุณ เหตุผล: ' || v_reason || ' · คุณยังใช้งานอย่างอื่นได้ตามปกติ', 500), '/profile/edit', 'profile_hidden:' || p_user_id::text || ':' || extract(epoch from now())::bigint::text);
  perform audit.write_admin_event('athlete_profile.hidden', 'athlete_profile', p_user_id::text, 'Admin hid an athlete profile',
    jsonb_build_object('role', v_role, 'is_public', v_public), jsonb_build_object('reason', v_reason));
end;
$$;
revoke all on function public.admin_hide_athlete_profile(uuid, text) from public, anon, service_role;
grant execute on function public.admin_hide_athlete_profile(uuid, text) to authenticated;

create or replace function public.admin_unhide_athlete_profile(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text := public.admin_control_target(p_user_id, p_reason);
  v_hidden timestamptz;
begin
  select h.hidden_at into v_hidden from public.athlete_profile_holds h where h.user_id = p_user_id;
  if not found then
    raise exception 'NOT_HIDDEN' using errcode = 'P0001';
  end if;
  -- The profile stays private: publishing again is the owner's choice, under the consent rules.
  delete from public.athlete_profile_holds where user_id = p_user_id;
  update public.player_ranks set hidden_by_admin = false where player_id = p_user_id;
  perform public.create_notification(p_user_id, 'account_notice', 'เปิดโปรไฟล์เป็นสาธารณะได้อีกครั้ง',
    left('ผู้ดูแลระบบยกเลิกการซ่อนแล้ว · ' || v_reason || ' · โปรไฟล์ยังเป็นส่วนตัว เปิดเป็นสาธารณะได้ที่หน้าแก้ไขโปรไฟล์', 500), '/profile/edit', 'profile_unhidden:' || p_user_id::text || ':' || extract(epoch from now())::bigint::text);
  perform audit.write_admin_event('athlete_profile.unhidden', 'athlete_profile', p_user_id::text, 'Admin unhid an athlete profile',
    jsonb_build_object('role', v_role, 'hidden_at', v_hidden), jsonb_build_object('reason', v_reason));
end;
$$;
revoke all on function public.admin_unhide_athlete_profile(uuid, text) from public, anon, service_role;
grant execute on function public.admin_unhide_athlete_profile(uuid, text) to authenticated;

create or replace function public.admin_make_organizer(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role text := public.admin_control_target(p_user_id, p_reason);
begin
  if v_role is distinct from 'user' then
    raise exception 'NOT_A_USER' using errcode = 'P0001', detail = coalesce(v_role, 'null');
  end if;
  update public.profiles set role = 'organizer' where id = p_user_id;
  -- A request still waiting is answered by this, so it leaves the queue at /admin/organizers.
  update public.organizer_requests
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = v_reason
  where user_id = p_user_id and status = 'pending';
  perform public.create_notification(p_user_id, 'organizer_decision', 'คุณได้รับสิทธิ์ผู้จัดการแข่งแล้ว',
    'ผู้ดูแลระบบให้สิทธิ์ผู้จัดการแข่งกับบัญชีของคุณ ตอนนี้เปิดรับสมัครรายการแข่ง ยืนยันสลิป และบันทึกผลการแข่งได้แล้ว',
    '/dashboard', 'organizer_granted:' || p_user_id::text || ':' || extract(epoch from now())::bigint::text);
  perform audit.write_admin_event('account.made_organizer', 'profile', p_user_id::text, 'Admin made an account an organizer',
    jsonb_build_object('role', v_role), jsonb_build_object('role', 'organizer', 'reason', v_reason));
end;
$$;
revoke all on function public.admin_make_organizer(uuid, text) from public, anon, service_role;
grant execute on function public.admin_make_organizer(uuid, text) to authenticated;

commit;

-- Outside the transaction above (see the notification types).
alter table public.notifications validate constraint notifications_notification_type_check;
