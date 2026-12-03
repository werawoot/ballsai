-- Rollback of SQL118, either project, as postgres. Removes admin_review_payment and puts back
-- SQL105's confirm_payment_safely and reject_payment_safely (with their admin exceptions) and
-- sql/101's payments_update_organizer_admin. Decisions already made stay as they are, and their
-- audit entries and notifications stay.

begin;

drop function if exists public.admin_review_payment(uuid, text, text);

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

  if v_role <> 'admin' and v_organizer_id is distinct from v_user_id then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(v_payment.slip_url, '')), '') is null then
    raise exception 'SLIP_REQUIRED' using errcode = 'P0001';
  end if;

  -- A rejected slip is final (owner, 25 Nov 2026); the coach sends a new one (sql/105).
  if v_role <> 'admin' and v_payment.status = 'rejected' then
    raise exception 'PAYMENT_REJECTED' using errcode = 'P0001';
  end if;

  select status into v_team_status
  from public.teams
  where id = v_payment.team_id
  for update;

  if v_role <> 'admin' and v_team_status is distinct from 'pending' and v_team_status is distinct from 'confirmed' then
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

  if v_role <> 'admin' and v_organizer_id is distinct from v_user_id then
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

  if v_role <> 'admin' and v_team_status is distinct from 'pending' then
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

drop policy if exists "payments_update_organizer" on public.payments;
drop policy if exists "payments_update_organizer_admin" on public.payments;
create policy "payments_update_organizer_admin"
on public.payments
for update
to authenticated
using (
  public.is_admin()
  or exists (
    select 1
    from public.tournaments tr
    where tr.id = payments.tournament_id
      and tr.organizer_id = auth.uid()
  )
)
with check (
  public.is_admin()
  or exists (
    select 1
    from public.tournaments tr
    where tr.id = payments.tournament_id
      and tr.organizer_id = auth.uid()
  )
);

commit;
