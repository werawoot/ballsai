-- Sandbox only for SQL117 (see sql/checks/117-sandbox-base.sql). Seven checks: only an admin reads the
-- queues; a registered team with no slip is in no_slip; a slip waiting is in waiting, oldest first; a
-- team whose slips are all rejected is in rejected once, with the latest reason; a team that sent a new
-- slip after a rejection is in waiting and not rejected; pages follow (since, team id); a wrong kind is
-- refused; the counts still match SQL116's. Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table got (kind text, page int, team_id uuid, since timestamptz, reason text, organizer_name text, coach_name text);
create temp table counted (tournament_id uuid, teams_total int, teams_pending int, teams_confirmed int, slips_waiting int, rejected_waiting int);
grant all on result, got, counted to authenticated;
select pg_temp.as_user('');
delete from public.payments; delete from public.teams; delete from public.tournaments; delete from public.profiles; delete from auth.users;
insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-000000000061'), ('00000000-0000-4000-8000-000000000062');
insert into public.profiles (id, role, full_name) values ('00000000-0000-4000-8000-0000000000a1', 'admin', 'Admin'), ('00000000-0000-4000-8000-000000000061', 'organizer', 'Org One'), ('00000000-0000-4000-8000-000000000062', 'user', 'Coach One');
insert into public.tournaments (id, organizer_id) values ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000061');
insert into public.teams (id, tournament_id, status, created_by, created_at) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-0000000000f1', 'pending', '00000000-0000-4000-8000-000000000062', now() - interval '9 days'),  -- no slip
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-0000000000f1', 'pending', '00000000-0000-4000-8000-000000000062', now() - interval '8 days'),  -- waiting, older
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-0000000000f1', 'pending', '00000000-0000-4000-8000-000000000062', now() - interval '7 days'),  -- rejected twice
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-0000000000f1', 'pending', '00000000-0000-4000-8000-000000000062', now() - interval '6 days'),  -- rejected, then a new slip
  ('00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-0000000000f1', 'confirmed', '00000000-0000-4000-8000-000000000062', now() - interval '5 days'),
  ('00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-0000000000f1', 'pending', '00000000-0000-4000-8000-000000000062', now() - interval '4 days');  -- waiting, newer
insert into public.payments (team_id, tournament_id, status, created_at, rejected_at, rejection_reason) values
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-0000000000f1', 'pending', now() - interval '6 days', null, null),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-0000000000f1', 'rejected', now() - interval '6 days', now() - interval '5 days', 'old reason'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-0000000000f1', 'rejected', now() - interval '4 days', now() - interval '3 days', 'latest reason'),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-0000000000f1', 'rejected', now() - interval '5 days', now() - interval '4 days', 'x'),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-0000000000f1', 'pending', now() - interval '2 days', null, null),
  ('00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-0000000000f1', 'confirmed', now() - interval '5 days', null, null),
  ('00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-0000000000f1', 'pending', now() - interval '3 days', null, null);

create or replace function pg_temp.read(p_kind text, p_page int, p_after_at timestamptz default null, p_after_id uuid default null, p_limit int default 25) returns boolean language plpgsql as $$
begin
  insert into got select p_kind, p_page, s.team_id, s.since, s.rejection_reason, s.organizer_name, s.coach_name from public.admin_stuck_teams(p_kind, p_after_at, p_after_id, p_limit) s;
  return true;
exception when others then raise notice 'read %: %', p_kind, sqlerrm; return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-000000000062'); set role authenticated;
insert into result values ('only_an_admin_reads_the_queues', not pg_temp.read('waiting', 0));
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
select pg_temp.read('no_slip', 1); select pg_temp.read('waiting', 1); select pg_temp.read('rejected', 1);
insert into result select 'registered_never_paid_is_in_no_slip', (select array_agg(team_id) from got where kind = 'no_slip') = array['00000000-0000-4000-8000-000000000201']::uuid[]
  and exists (select 1 from got where kind = 'no_slip' and organizer_name = 'Org One' and coach_name = 'Coach One');
insert into result select 'waiting_oldest_first_with_resent_team', (select array_agg(team_id order by since) from got where kind = 'waiting') = array['00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-000000000204']::uuid[];
insert into result select 'rejected_once_with_latest_reason_not_resent', (select array_agg(team_id) from got where kind = 'rejected') = array['00000000-0000-4000-8000-000000000203']::uuid[]
  and (select reason from got where kind = 'rejected') = 'latest reason';
select pg_temp.read('waiting', 2, null, null, 1);
select pg_temp.read('waiting', 3, (select since from got where kind = 'waiting' and page = 2), (select team_id from got where kind = 'waiting' and page = 2), 1);
insert into result select 'pages_follow_since_and_team', (select team_id from got where kind = 'waiting' and page = 3) = '00000000-0000-4000-8000-000000000206';
insert into result values ('wrong_kind_refused', not pg_temp.read('everything', 9));
insert into counted select * from public.admin_tournament_counts(array['00000000-0000-4000-8000-0000000000f1']::uuid[]);
reset role;
insert into result select 'counts_match_sql116', exists (select 1 from counted where teams_total = 6 and teams_pending = 5 and teams_confirmed = 1 and slips_waiting = 3 and rejected_waiting = 1);

select pg_temp.as_user('');
delete from public.payments; delete from public.teams; delete from public.tournaments; delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
