-- Rollback of SQL119, either project, as postgres. Puts back SQL112's complete_account_deletion_request
-- (close the request only; the sign-in account is removed by hand). Accounts already deleted or
-- locked stay so, and their audit entries stay. The indexes SQL119 added go.

begin;

drop index if exists public.payments_user_id_idx;
drop index if exists public.team_members_invited_by_idx;
drop index if exists public.coach_attestations_coach_id_idx;
drop index if exists public.coach_verified_fields_coach_id_idx;
drop index if exists public.match_plans_created_by_idx;
drop index if exists public.organization_members_invited_by_idx;
drop index if exists public.venue_photos_uploaded_by_idx;
drop index if exists public.verification_evidence_submitted_by_idx;
drop index if exists public.venue_booking_coordination_actor_id_idx;
drop index if exists public.venue_booking_coordination_resolved_by_idx;
drop index if exists public.coach_skill_assessments_coach_id_idx;
drop index if exists public.match_result_submissions_requested_by_idx;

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
