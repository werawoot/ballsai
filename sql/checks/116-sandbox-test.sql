-- Sandbox only for SQL116 (see sql/checks/116-sandbox-base.sql). Five checks: only an admin counts;
-- teams are counted by status without drafts; slips waiting are the pending ones; a team whose latest
-- slip was rejected and has no new one counts as owing a slip, one that sent a new slip does not;
-- more than 50 ids is refused. Rebuilds its own rows each run, leaves none behind.
\set ON_ERROR_STOP 0
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table result (check_name text, ok boolean);
create temp table counted (tournament_id uuid, teams_total int, teams_pending int, teams_confirmed int, slips_waiting int, rejected_waiting int);
grant all on result, counted to authenticated;
select pg_temp.as_user('');
delete from public.payments; delete from public.teams; delete from public.tournaments;
delete from public.profiles; delete from auth.users;
insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-000000000051');
insert into public.profiles (id, role) values ('00000000-0000-4000-8000-0000000000a1', 'admin'), ('00000000-0000-4000-8000-000000000051', 'organizer');
insert into public.tournaments (id) values ('00000000-0000-4000-8000-0000000000f1'), ('00000000-0000-4000-8000-0000000000f2');
insert into public.teams (id, tournament_id, status) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-0000000000f1', 'pending'),   -- slip waiting
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-0000000000f1', 'pending'),   -- rejected, no new slip
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000000f1', 'pending'),   -- rejected, then a new slip
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-0000000000f1', 'confirmed'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-0000000000f1', 'draft');
insert into public.payments (team_id, tournament_id, status) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-0000000000f1', 'pending'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-0000000000f1', 'rejected'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000000f1', 'rejected'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000000f1', 'pending'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-0000000000f1', 'confirmed');

create or replace function pg_temp.count(p_ids uuid[]) returns boolean language plpgsql as $$
begin
  insert into counted select * from public.admin_tournament_counts(p_ids);
  return true;
exception when others then raise notice 'count: %', sqlerrm; return false;
end $$;

select pg_temp.as_user('00000000-0000-4000-8000-000000000051'); set role authenticated;
insert into result values ('only_an_admin_counts', not pg_temp.count(array['00000000-0000-4000-8000-0000000000f1']::uuid[]));
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
insert into result values ('_c', pg_temp.count(array['00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f2']::uuid[]));
insert into result select 'teams_by_status_without_drafts', (select ok from result where check_name = '_c')
  and exists (select 1 from counted where tournament_id = '00000000-0000-4000-8000-0000000000f1' and teams_total = 4 and teams_pending = 3 and teams_confirmed = 1)
  and exists (select 1 from counted where tournament_id = '00000000-0000-4000-8000-0000000000f2' and teams_total = 0);
insert into result select 'slips_waiting_are_the_pending_ones', exists (select 1 from counted where tournament_id = '00000000-0000-4000-8000-0000000000f1' and slips_waiting = 2);
insert into result select 'rejected_without_a_new_slip_owes_one', exists (select 1 from counted where tournament_id = '00000000-0000-4000-8000-0000000000f1' and rejected_waiting = 1);
insert into result values ('more_than_50_ids_refused', not pg_temp.count(array(select gen_random_uuid() from generate_series(1, 51))));
reset role;
delete from result where check_name = '_c';
select pg_temp.as_user('');
delete from public.payments; delete from public.teams; delete from public.tournaments;
delete from public.profiles; delete from auth.users;
select check_name, ok from result order by check_name;
