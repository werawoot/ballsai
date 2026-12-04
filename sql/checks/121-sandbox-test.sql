-- Sandbox only for SQL121. NEVER run on Staging or Production. After the SQL120 sandbox chain
-- (sql/checks/120-sandbox-base.sql, sql/120-admin-user-control-v1.sql):
--   psql -d <db> -f sql/checks/121-sandbox-test.sql     (adds Production's old policy; before SQL121: 1 of 3 true)
--   psql -d <db> -f sql/121-player-ranks-old-public-policy-v1.sql
--   psql -d <db> -f sql/checks/121-sandbox-test.sql     (after: 3 of 3 true; the old policy is added only once)
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
\set ON_ERROR_STOP 0
create temp table result (check_name text, ok boolean);
grant all on result to anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'player_ranks' and policyname = 'Anyone can view ranks')
     and not exists (select 1 from pg_class where relname = 'sql121_old_added') then
    create policy "Anyone can view ranks" on public.player_ranks for select to public using (true);
    create table public.sql121_old_added (at timestamptz default now());
  end if;
end $$;
delete from public.player_ranks;
insert into public.player_ranks (player_id, player_name, pts, hidden_by_admin) values
  (gen_random_uuid(), 'Shown', 10, false), (gen_random_uuid(), 'Hidden', 20, true);
set role anon;
insert into result select 'anyone_sees_a_shown_athlete', exists (select 1 from public.player_ranks where player_name = 'Shown');
insert into result select 'no_one_else_sees_a_hidden_athlete', not exists (select 1 from public.player_ranks where player_name = 'Hidden');
reset role;
insert into result select 'no_policy_opens_every_row', not exists (select 1 from pg_policies where tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL') and btrim(qual) = 'true');
select check_name, ok from result order by 1;
select count(*) filter (where ok) || ' of ' || count(*) || ' true' as summary from result;
delete from public.player_ranks;
