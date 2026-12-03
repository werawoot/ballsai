-- 118-admin-slip-review-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL105 (confirm_payment_safely, reject_payment_safely) and sql/35 (audit.write_admin_event).
-- Precheck: sql/118-admin-slip-review-precheck.sql.
-- Postcheck: sql/118-admin-slip-review-postcheck.sql.
-- Rollback: sql/118-admin-slip-review-down.sql.
--
-- Why (owner, 3 Dec 2026: "ทำให้แอดมินยืนยันสลิปได้เลยครับ", then "ยืนยัน/ปฏิเสธได้ + บันทึก"): an admin
-- decides a slip that waits on an organizer, from /admin/tournaments. The money goes to the organizer's
-- account and the admin sees only the slip, so every admin decision carries a reason and is audited.
-- What: admin_review_payment(payment, decision, reason), admin only.
--   * decision is 'confirm' or 'reject'; the reason (3 to 200 characters, trimmed) is required both ways.
--   * Only a slip still waiting (pending) of a team still waiting (pending). confirm_payment_safely and
--     reject_payment_safely let an admin overrule a decided slip or a team in another state; this does
--     not: an organizer's decision stands. The payment and the team are locked first, so two admins (or
--     an admin and the organizer) deciding at once get one decision and one PAYMENT_NOT_PENDING.
--   * Then the same function the organizer uses decides it (a confirm confirms the team too; a reject
--     notifies the coach through SQL110's trigger), and one audit entry records the admin, the payment,
--     the team, the tournament, the amount, the decision and the reason; never the slip's file path.
--   * A refused call changes nothing and writes no audit entry (one transaction).

begin;

do $$
begin
  if to_regprocedure('public.confirm_payment_safely(uuid)') is null or to_regprocedure('public.reject_payment_safely(uuid,text)') is null then raise exception 'SQL118 needs SQL105'; end if;
  if to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is null then raise exception 'SQL118 needs sql/35 (audit.write_admin_event)'; end if;
end;
$$;

create or replace function public.admin_review_payment(p_payment_id uuid, p_decision text, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_payment public.payments%rowtype;
  v_team_status text;
  v_status text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('confirm', 'reject') then
    raise exception 'INVALID_DECISION' using errcode = '22023';
  end if;
  if char_length(v_reason) not between 3 and 200 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_payment.status is distinct from 'pending' then
    raise exception 'PAYMENT_NOT_PENDING' using errcode = 'P0001';
  end if;
  select status into v_team_status from public.teams where id = v_payment.team_id for update;
  if v_team_status is distinct from 'pending' then
    raise exception 'TEAM_NOT_PENDING' using errcode = 'P0001';
  end if;

  if p_decision = 'confirm' then
    perform public.confirm_payment_safely(p_payment_id);
  else
    perform public.reject_payment_safely(p_payment_id, v_reason);
  end if;
  select status into v_status from public.payments where id = p_payment_id;

  perform audit.write_admin_event(
    'payment.admin_' || p_decision, 'payment', p_payment_id::text,
    case when p_decision = 'confirm' then 'Admin confirmed a slip for the organizer' else 'Admin rejected a slip for the organizer' end,
    jsonb_build_object('status', v_payment.status, 'team_id', v_payment.team_id, 'tournament_id', v_payment.tournament_id, 'amount', v_payment.amount),
    jsonb_build_object('status', v_status, 'reason', v_reason)
  );
  return v_status;
end;
$$;

revoke all on function public.admin_review_payment(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_review_payment(uuid, text, text) to authenticated;

commit;
