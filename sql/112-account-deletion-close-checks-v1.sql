-- 112-account-deletion-close-checks-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL111 (complete_account_deletion_request) and SQL108 (run_logs, run_goals).
-- Precheck: sql/112-account-deletion-close-checks-precheck.sql.
-- Postcheck: sql/112-account-deletion-close-checks-postcheck.sql.
-- Rollback: sql/112-account-deletion-close-checks-down.sql (back to SQL111's function).
--
-- Why (code review of SQL111, 2 Dec 2026): SQL111 refused to close a request only while the
-- account still had an athlete profile. Personal data the erasure also removes could still be
-- there, or come back before the account is removed: runs and the weekly goal (SQL108), the name
-- and phone on profiles, and the athlete's files in storage (the delete route removes them, but
-- a failed removal is only logged). And the "closed, account still to remove" list on
-- /admin/deletions is ordered by completed_at with no index.
-- What:
--   * complete_account_deletion_request is SQL111's word for word except the check before it
--     closes: DATA_NOT_ERASED while an athlete profile, a run, a run goal, or a name or phone on
--     profiles remains; FILES_NOT_ERASED while the account has files in athlete-highlights or
--     athlete-avatars (both stored under "<user id>/", found through the bucket and name index).
--   * account_deletion_requests_closed_idx on (completed_at, id) where completed_at is not null.

begin;

do $$
begin
  if to_regprocedure('public.complete_account_deletion_request(bigint)') is null then raise exception 'SQL112 needs SQL111'; end if;
  if to_regclass('public.run_logs') is null or to_regclass('public.run_goals') is null then raise exception 'SQL112 needs SQL108'; end if;
end;
$$;

create index if not exists account_deletion_requests_closed_idx
  on public.account_deletion_requests (completed_at, id)
  where completed_at is not null;

create or replace function public.complete_account_deletion_request(p_request_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.account_deletion_requests%rowtype;
  v_now timestamptz := now();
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
  set completed_at = v_now, completed_by = auth.uid()
  where id = p_request_id;

  perform audit.write_admin_event(
    'account_deletion.completed',
    'account_deletion_request',
    p_request_id::text,
    'Deletion request closed; the sign-in account is removed next in Supabase Auth',
    jsonb_build_object('user_id', v_request.user_id, 'requested_at', v_request.requested_at),
    jsonb_build_object('user_id', v_request.user_id, 'completed_at', v_now)
  );

  return jsonb_build_object('userId', v_request.user_id, 'completedAt', v_now);
end;
$$;

revoke all on function public.complete_account_deletion_request(bigint) from public, anon, service_role;
grant execute on function public.complete_account_deletion_request(bigint) to authenticated;

commit;
