-- Sandbox only for SQL131, after 131-sandbox-base.sql: 100,000 people, 2,000 tournaments, 40,000 teams. NEVER on Staging or
-- Production. Run it, then the main file, then it again: the rows are made once, and it prints the best of three in ms.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
do $$
begin
  if exists (select 1 from public.profiles where full_name = 'speed') then return; end if;
  insert into public.profiles select md5('p' || n)::uuid, case when n = 1 then 'admin' when n <= 201 then 'organizer' else 'user' end, 'speed' from generate_series(1, 100000) n;
  insert into public.tournaments select md5('t' || n)::uuid, md5('p' || (2 + n % 200))::uuid, 'open' from generate_series(1, 2000) n;
  insert into public.teams select md5('m' || n)::uuid, md5('t' || (1 + n % 2000))::uuid, md5('p' || (1000 + n))::uuid, 'confirmed' from generate_series(1, 40000) n;
  insert into public.payments (team_id, tournament_id, user_id, status) select md5('m' || n)::uuid, md5('t' || (1 + n % 2000))::uuid, md5('p' || (1000 + n))::uuid, 'pending' from generate_series(1, 40000) n;
  insert into public.team_members (team_id, athlete_id, invited_by, status) select md5('m' || (1 + n % 40000))::uuid, md5('p' || (1 + n % 100000))::uuid, md5('p' || (1001 + n % 40000))::uuid, 'accepted' from generate_series(1, 200000) n;
  insert into public.match_results select md5('r' || n)::uuid, md5('t' || (1 + n % 2000))::uuid from generate_series(1, 20000) n;
  insert into public.match_player_performances (match_result_id) select md5('r' || (1 + n % 20000))::uuid from generate_series(1, 200000) n;
  insert into public.player_ratings (player_id) select md5('p' || n)::uuid from generate_series(1, 50000) n;
  insert into public.rating_events (player_id) select md5('p' || (1 + n % 50000))::uuid from generate_series(1, 100000) n;
end $$;
analyze;
create or replace function pg_temp.best(p_who text, p_sql text) returns numeric language plpgsql as $$
declare v_best numeric; v_ms numeric; v_plan json; begin
  perform set_config('request.jwt.claims', json_build_object('sub', md5(p_who)::uuid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  for i in 1..3 loop
    execute 'explain (analyze, timing off, format json) ' || p_sql into v_plan;
    v_ms := (v_plan -> 0 ->> 'Planning Time')::numeric + (v_plan -> 0 ->> 'Execution Time')::numeric; v_best := least(v_best, v_ms);
  end loop;
  reset role; return round(v_best, 1);
end $$;
grant all on schema public to authenticated;
select 'organizer: teams of one of their tournaments (20)' as asked, pg_temp.best('p3', format('select * from public.teams where tournament_id = %L', md5('t1')::uuid)) as ms
union all select 'organizer: all their teams (200)', pg_temp.best('p3', format('select * from public.teams where tournament_id in (select id from public.tournaments where organizer_id = %L)', md5('p3')::uuid))
union all select 'organizer: payments of all their teams', pg_temp.best('p3', format('select * from public.payments where tournament_id in (select id from public.tournaments where organizer_id = %L)', md5('p3')::uuid))
union all select 'coach: every team they may see', pg_temp.best('p1500', 'select * from public.teams')
union all select 'coach: every payment they may see', pg_temp.best('p1500', 'select * from public.payments')
union all select 'coach: every roster row they may see', pg_temp.best('p1500', 'select * from public.team_members')
union all select 'coach: the roster of their team (5)', pg_temp.best('p1500', format('select * from public.team_members where team_id = %L', md5('m500')::uuid))
union all select 'admin: every team', pg_temp.best('p1', 'select * from public.teams')
union all select 'admin: every payment, newest first', pg_temp.best('p1', 'select count(*) from public.payments')
union all select 'anyone: match results (a public table)', pg_temp.best('p5000', 'select * from public.match_results')
union all select 'anyone: performances (a public table)', pg_temp.best('p5000', 'select * from public.match_player_performances')
union all select 'anyone: ratings (a public table)', pg_temp.best('p5000', 'select * from public.player_ratings')
union all select 'own profile', pg_temp.best('p5000', format('select * from public.profiles where id = %L', md5('p5000')::uuid));
