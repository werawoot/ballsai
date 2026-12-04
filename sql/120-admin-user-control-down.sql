-- Rollback of SQL120, either project, as postgres. Lifts every suspension (sign-in works again),
-- removes every admin hide (profiles stay private until their owners publish; rank rows return), drops the new
-- functions, tables, trigger and indexes, and puts back SQL77's guard. Roles set through
-- admin_make_organizer stay. The audit entries stay. Notifications of type account_notice are
-- deleted, because SQL89's type list does not allow them.

begin;

-- Not an account SQL119 locked when its deletion request closed: that one stays banned.
update auth.users u set banned_until = null from public.account_suspensions s
where s.user_id = u.id
  and not exists (select 1 from public.account_deletion_requests d where d.user_id = u.id and d.completed_at is not null);

drop function if exists public.admin_make_organizer(uuid, text);
drop function if exists public.admin_unhide_athlete_profile(uuid, text);
drop function if exists public.admin_hide_athlete_profile(uuid, text);
drop function if exists public.admin_unsuspend_account(uuid, text);
drop function if exists public.admin_suspend_account(uuid, text);
drop function if exists public.admin_control_target(uuid, text);
drop function if exists public.admin_account_controls(uuid[]);
drop function if exists public.admin_list_accounts(text, text, timestamptz, uuid, integer);
drop trigger if exists athlete_profiles_guard_admin_hidden on public.athlete_profiles;
drop function if exists public.athlete_profiles_guard_admin_hidden();
drop table if exists public.athlete_profile_holds;
drop table if exists public.account_suspensions;
drop trigger if exists profiles_audit_role_change on public.profiles;
drop function if exists public.profiles_audit_role_change();
drop policy if exists "player_ranks_select_public" on public.player_ranks;
create policy "player_ranks_select_public"
on public.player_ranks
for select
to anon, authenticated
using (true);
alter table public.player_ranks drop column if exists hidden_by_admin;
drop index if exists public.profiles_created_at_id_idx;
drop index if exists public.profiles_role_created_at_id_idx;

delete from public.notifications where notification_type = 'account_notice';
alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check
  check (notification_type in (
    'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
    'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
    'organizer_request', 'organizer_decision', 'tournament_closed'
  ));

-- SQL77's guard as it was.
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
  -- The SQL Editor, server jobs, sign-up (handle_new_user) and admins.
  if v_user is null or public.is_admin() then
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

commit;
