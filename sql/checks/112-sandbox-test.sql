-- Sandbox only for SQL112 (see sql/checks/112-sandbox-base.sql). Six checks, each true when a request
-- closes only once every kind of erased personal data is gone: the athlete profile, runs, the run
-- goal, the name or phone on profiles, and the athlete's files in storage; and a fully erased one
-- still closes. Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table refusal (who text, message text);
grant all on result, refusal to authenticated;
select pg_temp.as_user('');
delete from storage.objects; delete from public.run_logs; delete from public.run_goals;
delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-000000000021'), ('00000000-0000-4000-8000-000000000022'),
  ('00000000-0000-4000-8000-000000000023'), ('00000000-0000-4000-8000-000000000024'),
  ('00000000-0000-4000-8000-000000000025');
insert into public.profiles (id, role, full_name, phone) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin One', null),
  ('00000000-0000-4000-8000-000000000021', 'user', '', null),           -- fully erased
  ('00000000-0000-4000-8000-000000000022', 'user', '', null),           -- a run logged after erasure
  ('00000000-0000-4000-8000-000000000023', 'user', '', null),           -- a run goal left
  ('00000000-0000-4000-8000-000000000024', 'user', 'Back Again', null), -- name typed in again
  ('00000000-0000-4000-8000-000000000025', 'user', '', null);           -- a highlight file left
insert into public.run_logs (user_id) values ('00000000-0000-4000-8000-000000000022');
insert into public.run_goals (user_id) values ('00000000-0000-4000-8000-000000000023');
insert into storage.objects (bucket_id, name) values
  ('athlete-highlights', '00000000-0000-4000-8000-000000000025/highlight-1.mp4'),
  ('athlete-avatars', '00000000-0000-4000-8000-000000000099/photo.jpg');  -- someone else's
insert into public.account_deletion_requests (user_id, email)
  select id, 'x@example.test' from auth.users where id <> '00000000-0000-4000-8000-0000000000a1';

create or replace function pg_temp.closed(p_user text) returns boolean language plpgsql as $$
begin
  execute 'select public.complete_account_deletion_request($1)' using (select id from public.account_deletion_requests where user_id = p_user::uuid);
  return true;
exception when others then insert into refusal values (p_user, sqlerrm); return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('fully_erased_request_closes', pg_temp.closed('00000000-0000-4000-8000-000000000021'));
insert into result values ('refused_while_a_run_remains', not pg_temp.closed('00000000-0000-4000-8000-000000000022'));
insert into result values ('refused_while_a_run_goal_remains', not pg_temp.closed('00000000-0000-4000-8000-000000000023'));
insert into result values ('refused_while_a_name_remains', not pg_temp.closed('00000000-0000-4000-8000-000000000024'));
insert into result values ('refused_while_files_remain', not pg_temp.closed('00000000-0000-4000-8000-000000000025'));
reset role;
insert into result select 'files_named_as_files', exists (select 1 from refusal where who = '00000000-0000-4000-8000-000000000025' and message = 'FILES_NOT_ERASED');

select pg_temp.as_user('');
delete from storage.objects; delete from public.run_logs; delete from public.run_goals;
delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
