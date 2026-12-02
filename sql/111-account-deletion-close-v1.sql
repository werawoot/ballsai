-- 111-account-deletion-close-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs sql/data-deletion-v1.sql (account_deletion_requests) and sql/35 (audit.write_admin_event).
-- Precheck: sql/111-account-deletion-close-precheck.sql.
-- Postcheck: sql/111-account-deletion-close-postcheck.sql.
-- Rollback: sql/111-account-deletion-close-down.sql.
--
-- Why (owner, 2 Dec 2026: an admin page that looks after the whole system; the PDPA deletion
-- queue first): delete_my_athlete_data() erases an athlete's data and files a request for an
-- admin to remove the sign-in account, which the app cannot do (no service role key, AGENTS.md).
-- The Command Center only counted the requests. Two gaps:
--   * an admin could mark a request done with a plain UPDATE (policy deletion_requests_admin_update),
--     with no audit entry and no check that the data had been erased;
--   * the request row references auth.users ON DELETE CASCADE, so removing the account in the
--     Supabase dashboard also removes the request: no record that the request was honoured.
-- What:
--   * complete_account_deletion_request(id): admin only. Locks the row (two admins cannot both
--     close it), refuses one already closed, refuses while the account still has an athlete
--     profile (the erasure did not run or was undone), then marks it closed and writes an
--     admin_audit_logs entry. The audit entry keeps the account id and the dates, not the email
--     (the least that proves the request was honoured), and outlives the request row.
--   * The direct UPDATE policy goes, so closing a request is only possible through the function.
--   * The order the admin page asks for: close here first, then remove the account in Supabase.
-- No table, column or other function changes.

begin;

do $$
begin
  if to_regclass('public.account_deletion_requests') is null then raise exception 'SQL111 needs sql/data-deletion-v1.sql'; end if;
  if to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is null then raise exception 'SQL111 needs sql/35 (audit.write_admin_event)'; end if;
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
  if exists (select 1 from public.athlete_profiles ap where ap.user_id = v_request.user_id) then
    raise exception 'DATA_NOT_ERASED' using errcode = '55000';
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

drop policy if exists "deletion_requests_admin_update" on public.account_deletion_requests;

commit;
