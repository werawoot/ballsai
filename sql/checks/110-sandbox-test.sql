-- Sandbox only for SQL110 (see sql/checks/110-sandbox-base.sql). Five checks: a rejected slip
-- tells its payer, with the reason and the way back to the payment page; a replayed notice with the
-- same key is kept once; a second write of the status on a rejected payment fires the trigger and
-- tells nobody again; a confirmed slip makes no rejection notice; nobody else is told.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
select pg_temp.as_user('');
delete from public.notifications; delete from public.payments; delete from public.teams; delete from storage.objects;
insert into public.teams (id, name, tournament_id, created_by, status) values
  ('00000000-0000-4000-8000-000000000a01','ทีมเสือ','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1','pending'),
  ('00000000-0000-4000-8000-000000000a02','ทีมช้าง','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2','pending');
insert into public.payments (id, team_id, tournament_id, user_id, amount, promptpay, slip_url, status) values
  ('00000000-0000-4000-8000-000000000b01','00000000-0000-4000-8000-000000000a01','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1',500,'0812345678','00000000-0000-4000-8000-0000000000c1_a01_1.png','pending'),
  ('00000000-0000-4000-8000-000000000b02','00000000-0000-4000-8000-000000000a02','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2',500,'0812345678','00000000-0000-4000-8000-0000000000c2_a02_1.png','pending');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
select public.reject_payment_safely('00000000-0000-4000-8000-000000000b01', 'ยอดไม่ครบ 500 บาท');
select public.confirm_payment_safely('00000000-0000-4000-8000-000000000b02');
reset role;
select pg_temp.as_user('');
insert into result select 'payer_told_with_reason_and_link', exists (
  select 1 from public.notifications n
  where n.user_id = '00000000-0000-4000-8000-0000000000c1' and n.notification_type = 'team_status'
    and n.title like '%ทีมเสือ%' and n.body like '%ยอดไม่ครบ 500 บาท%'
    and n.href = '/tournaments/00000000-0000-4000-8000-0000000000f1?teamId=00000000-0000-4000-8000-000000000a01');
-- The trigger itself on a second status write (review, 28 Nov 2026): the old status is already
-- rejected, so it returns before create_notification; still one notice, and no notice for the reason alone.
update public.payments set status = 'rejected' where id = '00000000-0000-4000-8000-000000000b01';
update public.payments set rejection_reason = 'ยอดไม่ครบ' where id = '00000000-0000-4000-8000-000000000b01';
insert into result select 'repeated_status_write_tells_once', (select count(1) from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c1') = 1;
-- The same rejection seen again (a replayed write): still one notice.
select public.create_notification('00000000-0000-4000-8000-0000000000c1', 'team_status', 'x', 'x', null, 'payment_rejected:00000000-0000-4000-8000-000000000b01');
insert into result select 'told_once', (select count(1) from public.notifications where source_key = 'payment_rejected:00000000-0000-4000-8000-000000000b01') = 1
  and exists (select 1 from public.notifications where source_key = 'payment_rejected:00000000-0000-4000-8000-000000000b01' and title <> 'x');
insert into result select 'confirmed_slip_makes_no_rejection_notice', not exists (
  select 1 from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c2' and source_key like 'payment_rejected:%');
insert into result select 'nobody_else_told', not exists (
  select 1 from public.notifications where source_key like 'payment_rejected:%' and user_id <> '00000000-0000-4000-8000-0000000000c1');

delete from public.notifications; delete from public.payments; delete from public.teams;
select check_name, ok from result order by check_name;
