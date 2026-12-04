-- Sandbox only for SQL122. NEVER run on Staging or Production. After the SQL120 sandbox chain
-- (sql/checks/120-sandbox-base.sql, sql/120-admin-user-control-v1.sql):
--   psql -d <db> -f sql/checks/122-sandbox-test.sql   (seeds three accounts; before SQL122 the checks fail)
--   psql -d <db> -f sql/122-app-mode-v1.sql
--   psql -d <db> -f sql/checks/122-sandbox-test.sql   (after: 11 of 11 true; then apply SQL122 again
--   and run this once more: still 11 of 11, a re-run keeps the training choice of a ranked athlete)
-- The seed runs only once (marked by public.sql122_seeded) so the backfill is tested on rows that
-- existed before SQL122.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
\set ON_ERROR_STOP 0
create temp table result (check_name text, ok boolean);
grant all on result to anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_class where relname = 'sql122_seeded') then
    -- The SQL120 sandbox base has a bare team_members (no team, no status); give it SQL18's status.
    alter table public.team_members add column if not exists status text not null default 'pending';
    insert into auth.users (id, email) values
      ('00000000-0000-4000-8000-0000000122a1', 'fresh122@example.test'),
      ('00000000-0000-4000-8000-0000000122a2', 'team122@example.test'),
      ('00000000-0000-4000-8000-0000000122a3', 'rank122@example.test')
    on conflict do nothing;
    insert into public.profiles (id, full_name) values
      ('00000000-0000-4000-8000-0000000122a1', 'Fresh'), ('00000000-0000-4000-8000-0000000122a2', 'Team'),
      ('00000000-0000-4000-8000-0000000122a3', 'Rank')
    on conflict (id) do nothing;
    insert into public.team_members (athlete_id, status) values ('00000000-0000-4000-8000-0000000122a2', 'accepted');
    insert into public.player_ranks (player_id, player_name, pts) values ('00000000-0000-4000-8000-0000000122a3', 'Rank', 5);
    create table public.sql122_seeded (at timestamptz default now());
  end if;
end $$;

insert into result select 'new_and_unlinked_starts_in_training', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a1') = 'training';
insert into result select 'accepted_team_member_starts_in_compete', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a2') = 'compete';
insert into result select 'ranked_athlete_starts_in_compete', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a3') = 'compete'
  or exists (select 1 from pg_class where relname = 'sql122_rerun');
insert into result select 'constraint_validated', (select convalidated from pg_constraint where conname = 'profiles_app_mode_check');
-- A re-run must not undo a choice: the ranked athlete picks training; the next run of the file keeps it.
do $$ begin
  if not exists (select 1 from pg_class where relname = 'sql122_rerun') then
    update public.profiles set app_mode = 'training' where id = '00000000-0000-4000-8000-0000000122a3';
    create table public.sql122_rerun (at timestamptz default now());
    insert into result values ('rerun_keeps_choice', true);  -- checked on the next run
  else
    insert into result select 'rerun_keeps_choice', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a3') = 'training';
  end if;
end $$;

-- As the fresh athlete.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000122a1', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000122a1","role":"authenticated"}', false);
set role authenticated;
do $$ begin perform public.set_my_app_mode('compete'); perform public.set_my_app_mode('compete'); insert into result values ('switch_is_idempotent', true);
exception when others then insert into result values ('switch_is_idempotent', false); end $$;
do $$ begin perform public.set_my_app_mode('admin'); insert into result values ('unknown_mode_refused', false);
exception when others then insert into result values ('unknown_mode_refused', sqlerrm = 'APP_MODE_INVALID'); end $$;
reset role;
insert into result select 'own_row_switched', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a1') = 'compete';
insert into result select 'nobody_else_changed', (select app_mode from public.profiles where id = '00000000-0000-4000-8000-0000000122a2') = 'compete'
  and (select role from public.profiles where id = '00000000-0000-4000-8000-0000000122a1') is not distinct from 'user';
update public.profiles set app_mode = 'training' where id = '00000000-0000-4000-8000-0000000122a1';

select set_config('request.jwt.claim.sub', '', false);
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
do $$ begin perform public.set_my_app_mode('compete'); insert into result values ('signed_out_cannot_call', false);
exception when insufficient_privilege then insert into result values ('signed_out_cannot_call', true);
when others then insert into result values ('signed_out_cannot_call', false); end $$;
reset role;
do $$ begin update public.profiles set app_mode = 'pro' where id = '00000000-0000-4000-8000-0000000122a1'; insert into result values ('check_constraint_holds', false);
exception when others then insert into result values ('check_constraint_holds', true); end $$;

select check_name, ok from result order by check_name;
select count(*) filter (where ok) || ' of ' || count(*) as passed from result;
