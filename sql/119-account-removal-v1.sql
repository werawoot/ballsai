-- 119-account-removal-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL111 and SQL112 (complete_account_deletion_request). Rollback: sql/119-account-removal-down.sql
-- (back to SQL112's function). Precheck/postcheck: sql/119-account-removal-precheck.sql, -postcheck.sql.
--
-- Why (T68; owner, 3 Dec 2026: "แอดมินปิดคำขอ = ลบทันที" and "ปิดการเข้าระบบ + ลบชื่อ/อีเมล"): after an
-- athlete erases their data, the admin closed the request and then had to delete the sign-in account
-- by hand in Supabase, one by one, which does not scale; and an account that other people's records
-- point to (a tournament it ran, a team it made, a slip it paid, a member it invited, an attestation
-- it wrote) could not be deleted at all, not even by hand: those references stop a delete.
-- What: complete_account_deletion_request(id) as SQL112 (admin only, row lock, refuses one already
-- closed, refuses while the athlete data or files remain), then, in the same transaction:
--   * deletes the sign-in account (auth.users). Its own rows go with it (profiles, the request row and
--     the rest that cascade); the audit entry is the record (Supabase: "You may delete users
--     directly", supabase.com/docs/guides/auth/managing-user-data). Outcome 'deleted'.
--   * if a reference stops the delete (foreign_key_violation), the delete is undone and the account is
--     locked instead: auth.users loses email, phone, password and metadata and is banned until
--     2999-12-31; its sign-in identities and sessions (and refresh tokens) are removed, so no one can
--     sign in to it again; the profile loses name, email, phone, province, team, position, birth year
--     and onboarding answers and its role becomes 'user'; the request keeps no email. What others rely
--     on stays, but no longer names a person. Outcome 'locked', with the constraint that stopped it.
--   * one audit entry 'account_deletion.completed' with the outcome; never the email.
-- A token already issued stays valid until it expires (Supabase: deleting a user does not sign them
-- out); nothing of the person remains for it to reach.

begin;

do $$
begin
  if to_regprocedure('public.complete_account_deletion_request(bigint)') is null then raise exception 'SQL119 needs SQL111 and SQL112'; end if;
  if to_regclass('auth.identities') is null or to_regclass('auth.sessions') is null or to_regclass('auth.refresh_tokens') is null then raise exception 'SQL119 needs the Supabase auth tables'; end if;
end;
$$;

create or replace function public.complete_account_deletion_request(p_request_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.account_deletion_requests%rowtype;
  v_now timestamptz := now();
  v_outcome text;
  v_blocked_by text := '';
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  select * into v_request from public.account_deletion_requests where id = p_request_id for update;
  if not found then
    raise exception 'REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_request.completed_at is not null then
    raise exception 'ALREADY_COMPLETED' using errcode = '55000';
  end if;
  if v_request.user_id = auth.uid() then
    raise exception 'OWN_ACCOUNT' using errcode = '42501';
  end if;
  if exists (select 1 from public.athlete_profiles ap where ap.user_id = v_request.user_id)
    or exists (select 1 from public.run_logs r where r.user_id = v_request.user_id)
    or exists (select 1 from public.run_goals g where g.user_id = v_request.user_id)
    or exists (select 1 from public.profiles p where p.id = v_request.user_id and (coalesce(p.full_name, '') <> '' or p.phone is not null)) then
    raise exception 'DATA_NOT_ERASED' using errcode = '55000';
  end if;
  if exists (
    select 1 from storage.objects o
    where o.bucket_id in ('athlete-highlights', 'athlete-avatars')
      and o.name like v_request.user_id::text || '/%'
  ) then
    raise exception 'FILES_NOT_ERASED' using errcode = '55000';
  end if;

  update public.account_deletion_requests
  set completed_at = v_now, completed_by = auth.uid(), email = null
  where id = p_request_id;

  begin
    delete from auth.users where id = v_request.user_id;
    v_outcome := 'deleted';
  exception when foreign_key_violation then
    get stacked diagnostics v_blocked_by = constraint_name;
    v_outcome := 'locked';
    update auth.users
    set email = null, phone = null, encrypted_password = null, raw_user_meta_data = '{}'::jsonb,
        banned_until = '2999-12-31 00:00:00+00'
    where id = v_request.user_id;
    delete from auth.refresh_tokens where user_id = v_request.user_id::text;
    delete from auth.sessions where user_id = v_request.user_id;
    delete from auth.identities where user_id = v_request.user_id;
    update public.profiles
    set email = null, full_name = null, phone = null, province = null, team = null, position = null,
        birth_year = null, onboarding_persona = null, onboarding_sport = null, onboarding_goal = null,
        role = 'user'
    where id = v_request.user_id;
  end;

  perform audit.write_admin_event(
    'account_deletion.completed',
    'account_deletion_request',
    p_request_id::text,
    case when v_outcome = 'deleted' then 'Deletion request closed; the sign-in account was deleted'
         else 'Deletion request closed; the account was locked and its name and email removed (other records point to it)' end,
    jsonb_build_object('user_id', v_request.user_id, 'requested_at', v_request.requested_at),
    jsonb_build_object('user_id', v_request.user_id, 'completed_at', v_now, 'outcome', v_outcome, 'blocked_by', v_blocked_by)
  );

  return jsonb_build_object('userId', v_request.user_id, 'completedAt', v_now, 'outcome', v_outcome);
end;
$$;

revoke all on function public.complete_account_deletion_request(bigint) from public, anon, service_role;
grant execute on function public.complete_account_deletion_request(bigint) to authenticated;

commit;
