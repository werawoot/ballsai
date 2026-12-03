-- 118-admin-slip-review-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL105 (confirm_payment_safely, reject_payment_safely), SQL110 (create_notification and the
-- rejection notice) and sql/35 (audit.write_admin_event).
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
--   * The organizer is told in the app (owner: "แจ้งผู้จัด"): which team, confirmed or rejected by an
--     admin, and the reason, so they can check their own account.
--   * A refused call changes nothing and writes no audit entry (one transaction).
-- And the old ways around it close (owner, 3 Dec 2026: "ปิดด้วย"; SQL105 had let an admin do anything):
--   * confirm_payment_safely and reject_payment_safely: as SQL105, except that an admin who is not the
--     tournament's organizer passes only when admin_review_payment marked the call for this payment
--     (app.admin_review, local to the transaction), and the admin exceptions for a rejected slip and
--     for a team in another state are gone. An admin running their own tournament is its organizer.
--   * payments_update_organizer_admin (sql/101) becomes payments_update_organizer, without is_admin(): an admin cannot change a payment
--     row directly. The app never updates payments directly; the functions above are definer.
--     A repair by hand stays possible for the owner in the Supabase SQL editor (as postgres).

begin;

do $$
begin
  if to_regprocedure('public.confirm_payment_safely(uuid)') is null or to_regprocedure('public.reject_payment_safely(uuid,text)') is null then raise exception 'SQL118 needs SQL105'; end if;
  if to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is null then raise exception 'SQL118 needs sql/35 (audit.write_admin_event)'; end if;
  if to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is null then raise exception 'SQL118 needs create_notification (sql/17, sql/42)'; end if;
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
  v_team_name text;
  v_organizer_id uuid;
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
  select status, name into v_team_status, v_team_name from public.teams where id = v_payment.team_id for update;
  if v_team_status is distinct from 'pending' then
    raise exception 'TEAM_NOT_PENDING' using errcode = 'P0001';
  end if;

  perform set_config('app.admin_review', p_payment_id::text, true);
  if p_decision = 'confirm' then
    perform public.confirm_payment_safely(p_payment_id);
  else
    perform public.reject_payment_safely(p_payment_id, v_reason);
  end if;
  perform set_config('app.admin_review', '', true);
  select status into v_status from public.payments where id = p_payment_id;

  select organizer_id into v_organizer_id from public.tournaments where id = v_payment.tournament_id;
  if v_organizer_id is not null then
    perform public.create_notification(
      v_organizer_id,
      'team_status',
      left(case when p_decision = 'confirm' then 'แอดมินยืนยันสลิปของทีม ' else 'แอดมินปฏิเสธสลิปของทีม ' end || coalesce(v_team_name, ''), 160),
      left('เหตุผล: ' || v_reason || ' · ตรวจยอดในบัญชีของคุณได้ที่แดชบอร์ด', 500),
      '/dashboard',
      'payment_admin_review:' || p_payment_id::text
    );
  end if;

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

create or replace function public.confirm_payment_safely(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_payment public.payments%rowtype;
  v_organizer_id uuid;
  v_team_status text;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select role into v_role from public.profiles where id = v_user_id;
  if v_role is null or v_role not in ('organizer', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select organizer_id into v_organizer_id
  from public.tournaments
  where id = v_payment.tournament_id;

  -- An admin decides another organizer's slip only through admin_review_payment (sql/118), which
  -- marks this call for this payment; then it carries a reason and an audit entry.
  if v_organizer_id is distinct from v_user_id
     and not (v_role = 'admin' and current_setting('app.admin_review', true) = v_payment.id::text) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(v_payment.slip_url, '')), '') is null then
    raise exception 'SLIP_REQUIRED' using errcode = 'P0001';
  end if;

  -- A rejected slip is final (owner, 25 Nov 2026); the coach sends a new one (sql/105).
  -- No admin exception any more (owner, 3 Dec 2026: a decided slip is not overwritten).
  if v_payment.status = 'rejected' then
    raise exception 'PAYMENT_REJECTED' using errcode = 'P0001';
  end if;

  select status into v_team_status
  from public.teams
  where id = v_payment.team_id
  for update;

  if v_team_status is distinct from 'pending' and v_team_status is distinct from 'confirmed' then
    raise exception 'TEAM_NOT_PENDING' using errcode = 'P0001';
  end if;

  -- The one place a payment's status may change (enforce_payment_rules, sql/103).
  perform set_config('app.confirming_payment', v_payment.id::text, true);

  update public.payments
  set status = 'confirmed'
  where id = v_payment.id and status <> 'confirmed';

  update public.teams
  set status = 'confirmed'
  where id = v_payment.team_id and status = 'pending';

  perform set_config('app.confirming_payment', '', true);
end;
$$;

revoke all on function public.confirm_payment_safely(uuid) from public, anon;
grant execute on function public.confirm_payment_safely(uuid) to authenticated, service_role;

create or replace function public.reject_payment_safely(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_payment public.payments%rowtype;
  v_organizer_id uuid;
  v_team_status text;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select role into v_role from public.profiles where id = v_user_id;
  if v_role is null or v_role not in ('organizer', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if char_length(v_reason) not between 1 and 200 then
    raise exception 'REJECTION_REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select organizer_id into v_organizer_id
  from public.tournaments
  where id = v_payment.tournament_id;

  -- An admin decides another organizer's slip only through admin_review_payment (sql/118), which
  -- marks this call for this payment; then it carries a reason and an audit entry.
  if v_organizer_id is distinct from v_user_id
     and not (v_role = 'admin' and current_setting('app.admin_review', true) = v_payment.id::text) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- Only a slip waiting for review is rejected; a confirmed one is final (sql/102, sql/105).
  if v_payment.status is distinct from 'pending' then
    raise exception 'PAYMENT_NOT_PENDING' using errcode = 'P0001';
  end if;

  select status into v_team_status
  from public.teams
  where id = v_payment.team_id
  for update;

  -- No admin exception any more (owner, 3 Dec 2026).
  if v_team_status is distinct from 'pending' then
    raise exception 'TEAM_NOT_PENDING' using errcode = 'P0001';
  end if;

  perform set_config('app.confirming_payment', v_payment.id::text, true);

  -- The row and its slip file stay as evidence (owner, 25 Nov 2026); the team keeps waiting.
  update public.payments
  set status = 'rejected', rejection_reason = v_reason, rejected_at = now()
  where id = v_payment.id;

  perform set_config('app.confirming_payment', '', true);
end;
$$;

revoke all on function public.reject_payment_safely(uuid, text) from public, anon;
grant execute on function public.reject_payment_safely(uuid, text) to authenticated, service_role;

drop policy if exists "payments_update_organizer_admin" on public.payments;
drop policy if exists "payments_update_organizer" on public.payments;
create policy "payments_update_organizer"
on public.payments
for update
to authenticated
using (
  exists (
    select 1
    from public.tournaments tr
    where tr.id = payments.tournament_id
      and tr.organizer_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.tournaments tr
    where tr.id = payments.tournament_id
      and tr.organizer_id = auth.uid()
  )
);

commit;
