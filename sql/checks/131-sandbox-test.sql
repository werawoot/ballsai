-- Sandbox only for SQL131, after 131-sandbox-base.sql in a throwaway local database of its own (no speed rows). NEVER run on
-- Staging or Production. Ten people, one of each kind, try every row of 19 tables: read, change, delete, and add one like it.
-- What each of them could do must be the same before the main file, after it, and after the rollback; and a policy opened
-- by mistake must show. How to run it: 131-sandbox-base.sql.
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

-- What `p_who` can do with one row, tried for real and taken back.
create function test.try(p_who text, p_sql text) returns text language plpgsql as $$
declare v_rows integer; begin
  perform set_config('request.jwt.claims', case when p_who = 'signed out' then '' else json_build_object('sub', test.id(p_who), 'role', 'authenticated')::text end, true);
  begin
    if p_who = 'signed out' then set local role anon; else set local role authenticated; end if;
    execute p_sql; get diagnostics v_rows = row_count;
    raise exception using errcode = 'P0TRY', message = case when v_rows = 1 then 'yes' else 'no' end;
  exception when sqlstate 'P0TRY' then return sqlerrm; when insufficient_privilege then return 'refused'; when unique_violation then return 'yes, but twice'; end;
end $$;
create function test.everything() returns table (who text, tbl text, line text, act text, answer text) language plpgsql as $$
declare t record; r record; w text; v_columns text; v_copy text; begin
  for t in select distinct c.relname from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace and c.relname <> 'venue_profiles' order by 1 loop
    select string_agg(quote_ident(attname), ', ') into v_columns from pg_attribute where attrelid = ('public.' || t.relname)::regclass and attnum > 0;
    for r in execute format('select id::text as id, to_jsonb(x) as j from public.%I x order by to_jsonb(x)::text', t.relname) loop
      v_copy := format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, %L)', t.relname, v_columns, v_columns, t.relname, r.j || jsonb_build_object('id', md5(r.id || 'copy')::uuid));
      foreach w in array array['signed out', 'admin', 'organizer1', 'organizer2', 'coach1', 'coach2', 'athlete', 'member', 'venue', 'nobody'] loop
        who := w; tbl := t.relname; line := r.id;
        act := 'read'; answer := test.try(w, format('select 1 from public.%I where id = %L', t.relname, r.id)); return next;
        act := 'change'; answer := test.try(w, format('update public.%I set id = id where id = %L', t.relname, r.id)); return next;
        act := 'delete'; answer := test.try(w, format('delete from public.%I where id = %L', t.relname, r.id)); return next;
        act := 'add'; answer := test.try(w, v_copy); return next;
      end loop;
    end loop;
  end loop;
end $$;
grant usage on schema test to anon, authenticated; grant execute on all functions in schema test to anon, authenticated;
create view test.written as select c.relname, p.polname, pg_get_expr(p.polqual, p.polrelid) as u, pg_get_expr(p.polwithcheck, p.polrelid) as w from pg_policy p join pg_class c on c.oid = p.polrelid;
create table test.written_before as select * from test.written;

create table test.before as select * from test.everything();
\ir :file
\ir :file
create table test.after as select * from test.everything();
-- A policy opened by mistake, and closed again.
select u as kept from test.written where polname = 'teams_select_owner_organizer_admin' \gset
alter policy teams_select_owner_organizer_admin on public.teams using (true);
create table test.opened as select * from test.everything();
alter policy teams_select_owner_organizer_admin on public.teams using (:kept);
\ir :down
create table test.back as select * from test.everything();

create function test.differ(p text) returns bigint language plpgsql as $$ declare n bigint; begin
  execute format('select count(*) from ((table test.before except table test.%1$I) union all (table test.%1$I except table test.before)) d', p) into n; return n; end $$;
select 'same_after' as check_name, test.differ('after') = 0 as ok
union all select 'same_after_the_rollback', test.differ('back') = 0
union all select 'an_opened_policy_shows', test.differ('opened') > 0
union all select 'written_as_before_after_the_rollback', not exists ((table test.written_before except table test.written) union all (table test.written except table test.written_before))
union all select 'many_tries', (select count(*) from test.before) > 1500
union all select 'each_act_allowed_and_not', (select count(distinct (act, answer = 'no' or answer = 'refused')) from test.before) = 8
order by 2, 1;
select act, answer, count(*) from test.before group by 1, 2 order by 1, 2;
