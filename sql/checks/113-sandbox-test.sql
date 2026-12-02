-- Sandbox only for SQL113 (see sql/checks/113-sandbox-base.sql). Nine checks, each true when the
-- owner's rules hold: only an admin searches; one full email finds one account whatever its case;
-- a name finds accounts whose name or athlete name starts with it, not ones that only contain it;
-- a typed % or _ is a letter, not a wildcard; no email leaves unmasked; each search is audited
-- without the query; pages follow the id; a too-short query is refused; the prefix index serves.
-- Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table found (q text, id uuid, email_masked text, role text, has_athlete_profile boolean, organizer_request text, deletion_requested_at timestamptz);
grant all on result, found to authenticated;
select pg_temp.as_user('');
delete from public.organizer_requests; delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-000000000031'),
  ('00000000-0000-4000-8000-000000000032'), ('00000000-0000-4000-8000-000000000033'),
  ('00000000-0000-4000-8000-000000000034');
insert into public.profiles (id, role, full_name, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin One', 'admin@example.test'),
  ('00000000-0000-4000-8000-000000000031', 'user', 'Somchai Dee', 'Somchai.Dee@Example.test'),
  ('00000000-0000-4000-8000-000000000032', 'organizer', 'Somsak Club', 'somsak@example.test'),
  ('00000000-0000-4000-8000-000000000033', 'user', '', 'kid@example.test'),
  ('00000000-0000-4000-8000-000000000034', 'user', 'Big Somboon', 'boon@example.test');
insert into public.athlete_profiles (user_id, display_name, is_public) values ('00000000-0000-4000-8000-000000000033', 'Somjai Junior', true);
insert into public.organizer_requests (user_id, status) values ('00000000-0000-4000-8000-000000000032', 'approved');
insert into public.account_deletion_requests (user_id, email) values ('00000000-0000-4000-8000-000000000031', 'Somchai.Dee@Example.test');

create or replace function pg_temp.search(p_q text, p_after uuid default null, p_limit int default 25) returns boolean language plpgsql as $$
begin
  insert into found select p_q, f.id, f.email_masked, f.role, f.has_athlete_profile, f.organizer_request, f.deletion_requested_at
  from public.admin_find_accounts(p_q, p_after, p_limit) f;
  return true;
exception when others then raise notice 'search %: %', p_q, sqlerrm; return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-000000000031'); set role authenticated;
insert into result values ('non_admin_cannot_search', not pg_temp.search('somchai.dee@example.test'));
reset role;

select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_e', pg_temp.search('SOMCHAI.DEE@example.TEST'));
insert into result select 'full_email_finds_one_any_case', (select ok from result where check_name = '_e')
  and (select count(1) from found where q = 'SOMCHAI.DEE@example.TEST') = 1
  and (select deletion_requested_at is not null from found where q = 'SOMCHAI.DEE@example.TEST');
insert into result values ('_n', pg_temp.search('som'));
insert into result select 'name_prefix_on_name_or_athlete_name', (select ok from result where check_name = '_n')
  and (select array_agg(id order by id) from found where q = 'som') = array['00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033']::uuid[]
  and (select organizer_request from found where q = 'som' and id = '00000000-0000-4000-8000-000000000032') = 'approved'
  and (select has_athlete_profile from found where q = 'som' and id = '00000000-0000-4000-8000-000000000033');
insert into result values ('_w', pg_temp.search('%%'));
insert into result select 'typed_wildcards_are_letters', (select ok from result where check_name = '_w') and not exists (select 1 from found where q = '%%');
insert into result select 'no_email_leaves_unmasked', not exists (select 1 from found where email_masked !~ '^.\*\*\*@')
  and exists (select 1 from found where email_masked = 'S***@Example.test');
insert into result values ('_p', pg_temp.search('som', '00000000-0000-4000-8000-000000000031', 1));
insert into result select 'pages_follow_the_id', (select ok from result where check_name = '_p')
  and (select array_agg(id) from found where q = 'som' and id = '00000000-0000-4000-8000-000000000032') is not null
  and (select count(1) from found where q = 'som') = 4;
insert into result values ('too_short_or_half_email_refused', not pg_temp.search('s') and not pg_temp.search('somchai@'));
reset role;
delete from result where check_name in ('_e', '_n', '_w', '_p');

select pg_temp.as_user('');
insert into result select 'search_audited_without_the_query',
  (select count(1) from public.admin_audit_logs where action = 'account.search') = 4
  and not exists (select 1 from public.admin_audit_logs where action = 'account.search' and (coalesce(after_data::text, '') ilike '%som%' or summary ilike '%som%'));

-- The prefix index serves a name search (the function puts the pattern in as a literal).
set enable_seqscan = off;
create temp table plan (line text);
do $$ declare r record; begin
  for r in execute 'explain select id from public.profiles where lower(full_name) like ''som%''' loop insert into plan values (r."QUERY PLAN"); end loop;
end $$;
insert into result select 'prefix_index_serves_a_name_search', exists (select 1 from plan where line like '%profiles_full_name_prefix_idx%');
reset enable_seqscan;

delete from public.organizer_requests; delete from public.admin_audit_logs; delete from public.account_deletion_requests; delete from public.athlete_profiles; delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
