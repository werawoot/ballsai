-- 110-payment-rejected-notification-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL105 (payments.rejection_reason, reject_payment_safely) and sql/17 + sql/42
-- (notifications, create_notification).
-- Precheck: sql/110-payment-rejected-notification-precheck.sql.
-- Postcheck: sql/110-payment-rejected-notification-postcheck.sql.
-- Rollback: sql/110-payment-rejected-notification-down.sql.
--
-- Why (owner, 28 Nov 2026: "แจ้งเตือนสลิปถูกปฏิเสธ"): since SQL105 an organizer rejects a slip with a
-- reason, but the coach who paid was told nothing; they had to open the payment page to find out.
-- What: a trigger after a payment becomes rejected tells its payer, in the app, the team, the reason
-- and the link back to the payment page, where the new slip goes. Type team_status (the app's team
-- group); source_key payment_rejected:<payment id>, so a repeated event tells them once. The team's
-- own confirmation is already told by notify_team_status_changed (sql/86). No table, type list or
-- other function changes.

begin;

do $$
begin
  if to_regprocedure('public.reject_payment_safely(uuid,text)') is null then raise exception 'SQL110 needs SQL105'; end if;
  if to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is null then raise exception 'SQL110 needs sql/17 (create_notification)'; end if;
end;
$$;

create or replace function public.notify_payment_rejected()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team text;
begin
  if new.status is distinct from 'rejected' or old.status is not distinct from 'rejected' then
    return new;
  end if;
  select t.name into v_team from public.teams t where t.id = new.team_id;
  perform public.create_notification(
    new.user_id,
    'team_status',
    left('สลิปค่าสมัครทีม ' || coalesce(v_team, '') || ' ถูกปฏิเสธ', 160),
    left('เหตุผล: ' || coalesce(new.rejection_reason, '-') || ' · ทีมยังรออยู่ แนบสลิปใหม่ได้ที่หน้าชำระเงิน', 500),
    '/tournaments/' || new.tournament_id::text || '?teamId=' || new.team_id::text,
    'payment_rejected:' || new.id::text
  );
  return new;
end;
$$;

revoke all on function public.notify_payment_rejected() from public, anon, authenticated;

drop trigger if exists payment_rejected_notify on public.payments;
create trigger payment_rejected_notify
after update of status on public.payments
for each row execute function public.notify_payment_rejected();

commit;
