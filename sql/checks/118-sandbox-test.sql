-- Sandbox only for SQL118 (see sql/checks/118-sandbox-base.sql). Fifteen checks, each true when the
-- owner's rule of 3 Dec 2026 holds ("ยืนยัน/ปฏิเสธได้ + บันทึก"): only an admin uses it; the admin
-- confirms or rejects a slip still waiting, with a reason either way; a slip already decided, or a
-- team no longer waiting, is left alone (the admin does not overrule an organizer's decision); each
-- decision is audited with the reason and without the slip's path; a refused call leaves no trace; the
-- organizer is told ("แจ้งผู้จัด"); and the old ways around it are closed ("ปิดด้วย"): an admin who is not
-- the organizer cannot call the SQL105 functions directly or change a payment row, while an organizer
-- still decides their own slips.
-- Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
grant all on result to authenticated;
select pg_temp.as_user('');
delete from public.notifications; delete from public.admin_audit_logs; delete from public.payments; delete from public.teams where id::text like '00000000-0000-4000-8000-0000000009%';
insert into public.teams (id, name, tournament_id, created_by, status) values
  ('00000000-0000-4000-8000-000000000901','to confirm','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1','pending'),
  ('00000000-0000-4000-8000-000000000902','to reject','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2','pending'),
  ('00000000-0000-4000-8000-000000000903','already rejected','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2','pending'),
  ('00000000-0000-4000-8000-000000000904','team turned down','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2','pending'),
  ('00000000-0000-4000-8000-000000000905','old way','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1','pending'),
  ('00000000-0000-4000-8000-000000000906','organizer own','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1','pending');
-- Payments made by the backend (no user), as the slip route makes them.
insert into public.payments (id, team_id, tournament_id, user_id, amount, promptpay, slip_url, status) values
  ('00000000-0000-4000-8000-000000000a01','00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1',500,'0812345678','c1_901.png','pending'),
  ('00000000-0000-4000-8000-000000000a02','00000000-0000-4000-8000-000000000902','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2',500,'0812345678','c2_902.png','pending'),
  ('00000000-0000-4000-8000-000000000a03','00000000-0000-4000-8000-000000000903','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2',500,'0812345678','c2_903.png','pending'),
  ('00000000-0000-4000-8000-000000000a04','00000000-0000-4000-8000-000000000904','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c2',500,'0812345678','c2_904.png','pending'),
  ('00000000-0000-4000-8000-000000000a05','00000000-0000-4000-8000-000000000905','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1',500,'0812345678','c1_905.png','pending'),
  ('00000000-0000-4000-8000-000000000a06','00000000-0000-4000-8000-000000000906','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000c1',500,'0812345678','c1_906.png','pending');
update public.payments set status = 'rejected', rejection_reason = 'organizer said no', rejected_at = now() where id = '00000000-0000-4000-8000-000000000a03';
update public.teams set status = 'rejected' where id = '00000000-0000-4000-8000-000000000904';

create or replace function pg_temp.direct(p_sql text) returns boolean language plpgsql as $$
declare n int;
begin execute p_sql; get diagnostics n = row_count; return n > 0 or p_sql like 'select%';
exception when others then raise notice 'direct %: %', left(p_sql, 60), sqlerrm; return false; end $$;
create or replace function pg_temp.review(p_payment text, p_decision text, p_reason text) returns boolean language plpgsql as $$
begin execute 'select public.admin_review_payment($1, $2, $3)' using p_payment::uuid, p_decision, p_reason; return true;
exception when others then raise notice 'admin_review_payment(%, %): %', p_payment, p_decision, sqlerrm; return false; end $$;

-- Only an admin.
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('organizer_cannot_use_the_admin_review', not pg_temp.review('00000000-0000-4000-8000-000000000a01', 'confirm', 'ตรวจยอดแล้ว'));
reset role;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000ad'); set role authenticated;
insert into result values ('a_reason_is_needed_both_ways', not pg_temp.review('00000000-0000-4000-8000-000000000a01', 'confirm', '  ') and not pg_temp.review('00000000-0000-4000-8000-000000000a02', 'reject', 'no') and not pg_temp.review('00000000-0000-4000-8000-000000000a01', 'confirm', repeat('ก', 201)));
insert into result values ('only_confirm_or_reject', not pg_temp.review('00000000-0000-4000-8000-000000000a01', 'delete', 'ตรวจยอดแล้ว'));
insert into result values ('_c', pg_temp.review('00000000-0000-4000-8000-000000000a01', 'confirm', '  ผู้จัดติดต่อไม่ได้ ตรวจยอด 500 บาทจากสลิปแล้ว  '));
insert into result select 'admin_confirms_a_waiting_slip_and_the_team', (select ok from result where check_name = '_c')
  and (select status from public.payments where id = '00000000-0000-4000-8000-000000000a01') = 'confirmed'
  and (select status from public.teams where id = '00000000-0000-4000-8000-000000000901') = 'confirmed';
insert into result values ('_r', pg_temp.review('00000000-0000-4000-8000-000000000a02', 'reject', 'ยอดในสลิปไม่ตรง'));
insert into result select 'admin_rejects_a_waiting_slip_team_waits_coach_told', (select ok from result where check_name = '_r')
  and (select status = 'rejected' and rejection_reason = 'ยอดในสลิปไม่ตรง' from public.payments where id = '00000000-0000-4000-8000-000000000a02')
  and (select status from public.teams where id = '00000000-0000-4000-8000-000000000902') = 'pending';
insert into result values ('a_decided_slip_is_not_overruled', not pg_temp.review('00000000-0000-4000-8000-000000000a03', 'confirm', 'ดูแล้วยอดถูก') and not pg_temp.review('00000000-0000-4000-8000-000000000a01', 'reject', 'เปลี่ยนใจ'));
insert into result values ('a_team_no_longer_waiting_is_left_alone', not pg_temp.review('00000000-0000-4000-8000-000000000a04', 'confirm', 'ตรวจยอดแล้ว'));
-- The old ways, as the admin, on another organizer's slips.
insert into result values ('admin_cannot_use_the_sql105_functions_directly',
  not pg_temp.direct($q$select public.confirm_payment_safely('00000000-0000-4000-8000-000000000a05')$q$)
  and not pg_temp.direct($q$select public.reject_payment_safely('00000000-0000-4000-8000-000000000a05', 'ไม่ผ่าน')$q$)
  and not pg_temp.direct($q$select public.confirm_payment_safely('00000000-0000-4000-8000-000000000a03')$q$));
insert into result values ('admin_cannot_change_a_payment_row', not pg_temp.direct($q$update public.payments set status = 'confirmed' where id = '00000000-0000-4000-8000-000000000a03'$q$));
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('organizer_still_decides_own_slips', pg_temp.direct($q$select public.confirm_payment_safely('00000000-0000-4000-8000-000000000a06')$q$));
reset role;
delete from result where check_name in ('_c', '_r');

select pg_temp.as_user('');
insert into result select 'coach_told_of_the_rejection', exists (select 1 from public.notifications where user_id = '00000000-0000-4000-8000-0000000000c2' and source_key = 'payment_rejected:00000000-0000-4000-8000-000000000a02');
insert into result select 'each_decision_audited_with_reason_not_the_slip',
  (select count(1) from public.admin_audit_logs) = 2
  and exists (select 1 from public.admin_audit_logs where action = 'payment.admin_confirm' and target_type = 'payment' and target_id = '00000000-0000-4000-8000-000000000a01'
    and after_data ->> 'reason' = 'ผู้จัดติดต่อไม่ได้ ตรวจยอด 500 บาทจากสลิปแล้ว' and after_data ->> 'status' = 'confirmed' and before_data ->> 'status' = 'pending')
  and exists (select 1 from public.admin_audit_logs where action = 'payment.admin_reject' and target_id = '00000000-0000-4000-8000-000000000a02' and after_data ->> 'reason' = 'ยอดในสลิปไม่ตรง')
  and not exists (select 1 from public.admin_audit_logs where coalesce(before_data::text, '') || coalesce(after_data::text, '') like '%.png%');
insert into result select 'organizer_told_of_each_admin_decision',
  (select count(1) from public.notifications where user_id = '00000000-0000-4000-8000-0000000000a1' and source_key like 'payment_admin_review:%') = 2
  and exists (select 1 from public.notifications where source_key = 'payment_admin_review:00000000-0000-4000-8000-000000000a02' and body like '%ยอดในสลิปไม่ตรง%');
insert into result select 'old_ways_left_the_slips_as_they_were',
  (select status from public.payments where id = '00000000-0000-4000-8000-000000000a05') = 'pending'
  and (select status from public.payments where id = '00000000-0000-4000-8000-000000000a03') = 'rejected';
insert into result select 'anon_cannot_call_it', to_regprocedure('public.admin_review_payment(uuid,text,text)') is not null and not has_function_privilege('anon', 'public.admin_review_payment(uuid,text,text)', 'execute');

delete from public.notifications; delete from public.admin_audit_logs; delete from public.payments where id::text like '00000000-0000-4000-8000-000000000a0%'; delete from public.teams where id::text like '00000000-0000-4000-8000-0000000009%';
select check_name, ok from result order by check_name;
