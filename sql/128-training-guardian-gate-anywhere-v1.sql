-- 128-training-guardian-gate-anywhere-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL63 (training), SQL95 (goals), SQL108 (runs). Not SQL96.
-- Precheck: sql/128-training-guardian-gate-anywhere-precheck.sql. Postcheck: -postcheck.sql.
-- Rollback: sql/128-training-guardian-gate-anywhere-down.sql.
--
-- Why: SQL127 refuses to run on Production, which has no self-tests table (SQL96 waits for the coach
-- review). This is SQL127 with that one gate put on only where the table exists; the function is
-- SQL127's word for word (what it refuses, and why, is written there). Production runs this file and
-- never SQL127. When SQL96 is applied later, run this file again: it adds the missing gate.
-- Running it twice, or after SQL127, changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.guardian_links') is null or to_regclass('public.training_checkins') is null
     or to_regclass('public.athlete_training_goals') is null
     or to_regclass('public.run_logs') is null or to_regclass('public.run_goals') is null then
    raise exception 'SQL128 needs SQL21, SQL63, SQL95 and SQL108';
  end if;
end;
$$;

-- Argument 1: the column holding the person. Argument 2: 'birth_date' when one is required.
create or replace function public.training_guardian_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_born date;
begin
  if v_person is distinct from auth.uid() then return new; end if;
  -- Stopping a programme, or changing its days, is always allowed.
  if tg_table_name = 'training_enrollments' and tg_op = 'UPDATE' then
    if to_jsonb(new) ->> 'status' <> 'active' or to_jsonb(old) ->> 'status' = 'active' then return new; end if;
  end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = v_person;
  if not found then return new; end if;
  if v_born is null then
    if tg_nargs > 1 and tg_argv[1] = 'birth_date' then
      raise exception 'TRAINING_BIRTH_DATE_REQUIRED' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if v_born > (public.training_today() - interval '11 years')::date
     and not exists (select 1 from public.guardian_links g
                     where g.athlete_id = v_person and g.status = 'accepted' and g.consent_at is not null) then
    raise exception 'TRAINING_GUARDIAN_REQUIRED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.training_guardian_gate() from public, anon, authenticated;

drop trigger if exists training_enrollments_guardian_gate on public.training_enrollments;
create trigger training_enrollments_guardian_gate before insert or update of status on public.training_enrollments
for each row execute function public.training_guardian_gate('athlete_id', 'birth_date');

drop trigger if exists training_checkins_guardian_gate on public.training_checkins;
create trigger training_checkins_guardian_gate before insert on public.training_checkins
for each row execute function public.training_guardian_gate('athlete_id');

drop trigger if exists athlete_training_goals_guardian_gate on public.athlete_training_goals;
create trigger athlete_training_goals_guardian_gate before insert on public.athlete_training_goals
for each row execute function public.training_guardian_gate('athlete_id');

do $$
begin
  if to_regclass('public.athlete_self_tests') is not null then
    drop trigger if exists athlete_self_tests_guardian_gate on public.athlete_self_tests;
    create trigger athlete_self_tests_guardian_gate before insert on public.athlete_self_tests
    for each row execute function public.training_guardian_gate('athlete_id', 'birth_date');
  end if;
end;
$$;

drop trigger if exists run_logs_guardian_gate on public.run_logs;
create trigger run_logs_guardian_gate before insert on public.run_logs
for each row execute function public.training_guardian_gate('user_id', 'birth_date');

drop trigger if exists run_goals_guardian_gate on public.run_goals;
create trigger run_goals_guardian_gate before insert on public.run_goals
for each row execute function public.training_guardian_gate('user_id');

commit;
