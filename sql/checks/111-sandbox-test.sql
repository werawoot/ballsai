-- Sandbox only for SQL111 (see sql/checks/111-sandbox-base.sql). Seven checks, each true when the
-- rule holds: only an admin closes a deletion request, only through the function, only once, only
-- after the athlete data is gone; closing writes an audit entry without the email, and that entry
-- outlives the account and the request row. Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
grant all on result to authenticated;
select pg_temp.as_user('');
delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-000000000011'),
  ('00000000-0000-4000-8000-000000000012'), ('00000000-0000-4000-8000-000000000013');
insert into public.profiles (id, role, full_name, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin One', 'admin@example.test'),
  ('00000000-0000-4000-8000-000000000011', 'user', '', 'erased@example.test'),
  ('00000000-0000-4000-8000-000000000012', 'user', 'Still Here', 'kept@example.test'),
  ('00000000-0000-4000-8000-000000000013', 'user', '', 'other@example.test');
-- 12 still has an athlete profile: the erasure did not run.
insert into public.athlete_profiles (user_id, display_name) values ('00000000-0000-4000-8000-000000000012', 'Still Here');
insert into public.account_deletion_requests (user_id, email) values
  ('00000000-0000-4000-8000-000000000011', 'erased@example.test'),
  ('00000000-0000-4000-8000-000000000012', 'kept@example.test'),
  ('00000000-0000-4000-8000-000000000013', 'other@example.test');

create or replace function pg_temp.closed(p_user text) returns boolean language plpgsql as $$
begin
  execute 'select public.complete_account_deletion_request($1)' using (select id from public.account_deletion_requests where user_id = p_user::uuid);
  return true;
exception when others then raise notice 'close %: %', p_user, sqlerrm; return false;
end $$;
create or replace function pg_temp.updated(p_user text) returns boolean language plpgsql as $$
declare n int;
begin
  update public.account_deletion_requests set completed_at = now() where user_id = p_user::uuid; get diagnostics n = row_count; return n = 1;
exception when others then raise notice 'update %: %', p_user, sqlerrm; return false;
end $$;

-- Someone who is not an admin, on their own request.
select pg_temp.as_user('00000000-0000-4000-8000-000000000011'); set role authenticated;
insert into result values ('non_admin_cannot_close', not pg_temp.closed('00000000-0000-4000-8000-000000000011'));
reset role;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('admin_cannot_close_with_a_plain_update', not pg_temp.updated('00000000-0000-4000-8000-000000000013'));
insert into result values ('_call', pg_temp.closed('00000000-0000-4000-8000-000000000011'));
insert into result select 'admin_closes_an_erased_request', (select ok from result where check_name = '_call')
  and (select completed_at is not null and completed_by = '00000000-0000-4000-8000-0000000000a1' from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-000000000011');
delete from result where check_name = '_call';
insert into result select 'close_is_audited_without_the_email', exists (
  select 1 from public.admin_audit_logs
  where action = 'account_deletion.completed' and target_type = 'account_deletion_request'
    and before_data ->> 'user_id' = '00000000-0000-4000-8000-000000000011'
    and position('erased@example.test' in coalesce(before_data::text, '') || coalesce(after_data::text, '') || summary) = 0);
insert into result values ('a_closed_request_is_not_closed_again', not pg_temp.closed('00000000-0000-4000-8000-000000000011'));
insert into result select 'refused_while_athlete_data_remains', not pg_temp.closed('00000000-0000-4000-8000-000000000012')
  and (select completed_at is null from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-000000000012');
reset role;

-- The admin then removes the sign-in account in Supabase Auth: the request row goes with it
-- (ON DELETE CASCADE); the audit entry stays as the record that the request was honoured.
select pg_temp.as_user('');
delete from auth.users where id = '00000000-0000-4000-8000-000000000011';
insert into result select 'audit_outlives_the_account', not exists (select 1 from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-000000000011')
  and exists (select 1 from public.admin_audit_logs where action = 'account_deletion.completed' and before_data ->> 'user_id' = '00000000-0000-4000-8000-000000000011');

delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
