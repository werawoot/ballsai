-- Sandbox only for SQL131, after 131-sandbox-base.sql in a throwaway local database of its own (no speed rows). NEVER run on
-- Staging or Production. Ten people, one of each kind, try every row of 19 tables: read it, delete it, add one
-- like it, and give all rows of a table another owner, team or status. What each of them could do must be the same before
-- the main file, after it, and after the rollback; and each half of each policy, opened by mistake, must show. How to run it: 131-sandbox-base.sql.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
create schema test;
create function test.id(p text) returns uuid language sql immutable as $$ select md5(p)::uuid $$;
insert into public.profiles select test.id(n), r, n from (values ('admin', 'admin'), ('organizer1', 'organizer'), ('organizer2', 'organizer'), ('coach1', 'user'), ('coach2', 'user'), ('athlete', 'user'), ('member', 'user'), ('venue', 'user'), ('nobody', 'user')) v(n, r);
insert into public.organizations values (test.id('org1'), '1'), (test.id('org2'), '2');
insert into public.organization_members (organization_id, user_id, status) values (test.id('org1'), test.id('member'), 'accepted'), (test.id('org1'), test.id('athlete'), 'pending'), (test.id('org2'), test.id('coach1'), 'accepted');
insert into public.organization_teams (organization_id, team_id) values (test.id('org1'), test.id('team1')), (test.id('org2'), test.id('team2'));
insert into public.tournaments values (test.id('open1'), test.id('organizer1'), 'open'), (test.id('closed1'), test.id('organizer1'), 'closed'), (test.id('draft1'), test.id('organizer1'), 'draft'), (test.id('open2'), test.id('organizer2'), 'open'), (test.id('draft2'), test.id('coach2'), 'draft');
insert into public.teams select test.id('team' || row_number() over ()), test.id(t), test.id(c), s from (values ('open1', 'coach1', 'pending'), ('open2', 'coach2', 'confirmed'), ('closed1', 'coach1', 'pending'), ('draft1', 'coach2', 'draft'), ('open2', 'coach1', 'pending'), ('open1', 'coach2', 'pending')) v(t, c, s);
insert into public.team_members (team_id, athlete_id, invited_by, status) values (test.id('team1'), test.id('athlete'), test.id('coach1'), 'accepted'), (test.id('team2'), test.id('athlete'), test.id('coach2'), 'pending'), (test.id('team3'), test.id('nobody'), test.id('coach1'), 'accepted');
insert into public.payments (team_id, tournament_id, user_id, status) select id, tournament_id, created_by, 'pending' from public.teams;
insert into public.payments (team_id, tournament_id, user_id, status) values (test.id('team1'), test.id('open2'), test.id('coach1'), 'pending'), (test.id('team2'), test.id('open2'), test.id('coach1'), 'pending'), (test.id('team1'), test.id('open1'), test.id('coach1'), 'confirmed');
insert into public.match_results values (test.id('m1'), test.id('open1')), (test.id('m2'), test.id('open2'));
insert into public.match_player_performances (match_result_id) values (test.id('m1')), (test.id('m2'));
insert into public.player_ranks (player_id, hidden_by_admin) values (test.id('athlete'), false), (test.id('nobody'), true);
insert into public.player_ratings (player_id) values (test.id('athlete')); insert into public.rating_events (player_id) values (test.id('athlete'));
insert into public.bds_wallets (user_id) values (test.id('athlete')), (test.id('coach1')); insert into public.bds_transactions (user_id) values (test.id('athlete')), (test.id('coach1'));
insert into public.verification_evidence (submitted_by) values (test.id('athlete')), (test.id('coach1')); insert into public.data_disputes (opened_by) values (test.id('athlete')), (test.id('coach1'));
insert into public.data_anomaly_flags (note) values ('x');
insert into public.venue_profiles values (test.id('v1'), test.id('venue'), true), (test.id('v2'), test.id('venue'), false);
insert into public.venue_photos (venue_id, moderation_status) values (test.id('v1'), 'visible'), (test.id('v1'), 'hidden'), (test.id('v2'), 'visible');

-- How many rows `p_who` reaches with a statement, tried for real and taken back.
create function test.try(p_who text, p_sql text) returns text language plpgsql as $$
declare v_rows integer; begin
  perform set_config('request.jwt.claims', case when p_who = 'signed out' then '' else json_build_object('sub', test.id(p_who), 'role', 'authenticated')::text end, true);
  begin
    if p_who = 'signed out' then set local role anon; else set local role authenticated; end if;
    execute p_sql; get diagnostics v_rows = row_count;
    raise exception using errcode = 'P0TRY', message = v_rows::text;
  exception when sqlstate 'P0TRY' then return sqlerrm; when insufficient_privilege then return 'refused'; when unique_violation then return 'reached, but twice'; end;
end $$;
-- Everybody, every table: read, delete and add each row, and give every row another owner, team or status, without a WHERE,
-- so that only the policies decide which rows and to whom.
-- p_only: one table's statements, for the many runs of the opened policies: a policy speaks for its own table.
create function test.everything(p_only text default null) returns table (who text, act text, answer text) language plpgsql as $$
declare v_acts text[]; v_sql text; w text; begin
  select array_agg(a) into v_acts from (
    select t, format('select 1 from public.%I where id = %L', t, id) as a from test.rows union all select t, format('delete from public.%I where id = %L', t, id) from test.rows
    union all select t, format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, %3$L)', t, (select string_agg(quote_ident(attname), ', ') from pg_attribute where attrelid = ('public.' || t)::regclass and attnum > 0), j || jsonb_build_object('id', md5(id || 'copy')::uuid)) from test.rows
    union all select t, format('update public.%I set %I = %L', t, col, val) from test.values) x where p_only is null or x.t = p_only;
  foreach v_sql in array v_acts loop
    foreach w in array array['signed out', 'admin', 'organizer1', 'organizer2', 'coach1', 'coach2', 'athlete', 'member', 'venue', 'nobody'] loop
      who := w; act := v_sql; answer := test.try(w, v_sql); return next;
    end loop;
  end loop;
end $$;
create table test.rows (t text, id text, j jsonb);
do $$ declare t text; begin
  for t in select distinct c.relname from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace and c.relname <> 'venue_profiles' loop
    execute format('insert into test.rows select %L, x.id::text, to_jsonb(x) from public.%I x', t, t);
  end loop; end $$;
-- Every value a column has anywhere, for that column: another tournament's id, another person's, another status.
create table test.values as
  with cells as (select t, e.key as col, e.value as val from test.rows, jsonb_each_text(j) e where e.key <> 'id' and e.value is not null)
  select distinct c.t, c.col, v.val from (select distinct t, col from cells) c join cells v on case
    when c.col in ('organizer_id', 'created_by', 'user_id', 'athlete_id', 'invited_by', 'player_id', 'submitted_by', 'opened_by') then v.col in ('organizer_id', 'created_by', 'athlete_id') else v.col = c.col end;
grant usage on schema test to anon, authenticated; grant execute on all functions in schema test to anon, authenticated;
create view test.written as select c.relname, p.polname, pg_get_expr(p.polqual, p.polrelid) as u, pg_get_expr(p.polwithcheck, p.polrelid) as w from pg_policy p join pg_class c on c.oid = p.polrelid;
create table test.written_before as select * from test.written;

create table test.before as select * from test.everything();
\ir :file
\ir :file
create table test.after as select * from test.everything();
-- Each half of each policy opened by mistake, one at a time, and closed again: every one must show.
create table test.opened (polname text, half text, shows bigint);
do $$ declare v record; h record; begin
  for v in select * from test.written_before b where exists (select 1 from test.written n where n.polname = b.polname and (n.u, n.w) is distinct from (b.u, b.w)) loop
    for h in select x.half, x.words from (values ('using', v.u), ('with check', v.w)) x(half, words) where x.words is not null loop
      execute format('alter policy %I on public.%I %s (true)', v.polname, v.relname, h.half);
      insert into test.opened select v.polname, h.half, count(*) from (select * from test.everything(v.relname) except table test.before) d;
      execute format('alter policy %I on public.%I %s (%s)', v.polname, v.relname, h.half, h.words);
    end loop;
  end loop; end $$;
-- They were closed with the old words, so the file runs once more.
\ir :file
\ir :down
create table test.back as select * from test.everything();

create function test.differ(p text) returns bigint language plpgsql as $$ declare n bigint; begin
  execute format('select count(*) from ((table test.before except table test.%1$I) union all (table test.%1$I except table test.before)) d', p) into n; return n; end $$;
select 'same_after' as check_name, test.differ('after') = 0 as ok
union all select 'same_after_the_rollback', test.differ('back') = 0
union all select 'every_opened_half_shows', (select bool_and(shows > 0) from test.opened)
union all select 'written_as_before_after_the_rollback', not exists ((table test.written_before except table test.written) union all (table test.written except table test.written_before))
union all select 'many_tries', (select count(*) from test.before) > 3000
order by 2, 1;
select polname, half, shows from test.opened where shows = 0;
select split_part(act, ' ', 1) as act, count(*) as tries, count(*) filter (where answer not in ('0', 'refused')) as reached, count(*) filter (where answer = 'refused') as refused from test.before group by 1 order by 1;
