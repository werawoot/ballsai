-- Sandbox only for SQL115 (see sql/checks/115-sandbox-base.sql). Six checks: a name search needs
-- 3 characters; 3 still finds; the audit entry names the accounts seen and not the query; a minor
-- without recorded consent shows as such; an adult does not show as a minor; an email search still
-- finds one account. Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table found (q text, row jsonb);
grant all on result, found to authenticated;
select pg_temp.as_user('');
delete from public.organizer_requests; delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-000000000041'), ('00000000-0000-4000-8000-000000000042');
insert into public.profiles (id, role, full_name, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin One', 'admin@example.test'),
  ('00000000-0000-4000-8000-000000000041', 'user', 'Somkid Young', 'young@example.test'),
  ('00000000-0000-4000-8000-000000000042', 'user', 'Somporn Adult', 'adult@example.test');
insert into public.athlete_profiles (user_id, display_name, birth_date, guardian_consent_at) values
  ('00000000-0000-4000-8000-000000000041', 'Somkid', current_date - interval '12 years', null),
  ('00000000-0000-4000-8000-000000000042', 'Somporn', current_date - interval '30 years', null);

create or replace function pg_temp.search(p_q text) returns boolean language plpgsql as $$
begin
  insert into found select p_q, to_jsonb(f) from public.admin_find_accounts(p_q) f;
  return true;
exception when others then raise notice 'search %: %', p_q, sqlerrm; return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('two_letter_name_refused', not pg_temp.search('so'));
insert into result values ('_3', pg_temp.search('som'));
insert into result select 'three_letters_still_find', (select ok from result where check_name = '_3') and (select count(1) from found where q = 'som') = 2;
insert into result select 'minor_without_consent_shows', exists (select 1 from found where q = 'som' and row ->> 'id' = '00000000-0000-4000-8000-000000000041' and (row ->> 'is_minor')::boolean and not (row ->> 'guardian_consent_recorded')::boolean and (row ->> 'birth_date_set')::boolean);
insert into result select 'adult_is_not_a_minor', exists (select 1 from found where q = 'som' and row ->> 'id' = '00000000-0000-4000-8000-000000000042' and not (row ->> 'is_minor')::boolean);
insert into result values ('_e', pg_temp.search('YOUNG@example.test'));
reset role;
insert into result select 'email_still_finds_one', (select ok from result where check_name = '_e') and (select count(1) from found where q = 'YOUNG@example.test') = 1;
delete from result where check_name in ('_3', '_e');
select pg_temp.as_user('');
insert into result select 'audit_names_accounts_not_the_query',
  exists (select 1 from public.admin_audit_logs where action = 'account.search' and after_data -> 'account_ids' ? '00000000-0000-4000-8000-000000000041')
  and not exists (select 1 from public.admin_audit_logs where action = 'account.search' and (after_data::text ilike '%young@%' or after_data::text ilike '%"som"%'));
delete from public.organizer_requests; delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
