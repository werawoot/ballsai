-- Rollback of SQL111, either project, as postgres. Back to the direct admin UPDATE policy of
-- sql/data-deletion-v1.sql and no complete_account_deletion_request. Requests closed through the
-- function stay closed, and their admin_audit_logs entries stay (the log is append-only).

begin;

drop function if exists public.complete_account_deletion_request(bigint);

drop policy if exists "deletion_requests_admin_update" on public.account_deletion_requests;
create policy "deletion_requests_admin_update"
on public.account_deletion_requests for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

commit;
