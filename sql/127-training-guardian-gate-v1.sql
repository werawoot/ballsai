-- 127-training-guardian-gate-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL63 (training), SQL95 (goals), SQL96 (self-tests), SQL108 (runs).
-- Precheck: sql/127-training-guardian-gate-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why (ADR-017 decisions 7 and 8): 11 and over sign up alone; under 11 starts only after a guardian
-- confirms. Until now that was one tick box on a page. This makes the database refuse it:
--   * starting (or restarting) a programme, a self-test and an athlete's run need a birth date on the
--     athlete profile, so leaving it empty is not a way round the next rule. An account with no athlete
--     profile (a coach who runs) is not asked. Sessions of a programme already running are not either;
--   * under 11, starting a programme, saving a session, a run, a weekly run goal, a self-test or a
--     training goal needs an accepted guardian link with its consent time, the same proof SQL21 asks
--     before a minor's profile can be public. When the guardian ends the link, saving stops.
-- A birth date is what the person typed. This does not prove an age; it stops a child who says so.
-- Nothing already saved is changed, hidden or deleted, and reading is not affected.
-- Before a row is refused only its owner is told why: a write for someone else is left to RLS, so the
-- message never reveals another child's age.
-- Nationwide: each write reads one athlete profile and one athlete's links, both by index.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.guardian_links') is null or to_regclass('public.training_checkins') is null
     or to_regclass('public.athlete_training_goals') is null or to_regclass('public.athlete_self_tests') is null
     or to_regclass('public.run_logs') is null or to_regclass('public.run_goals') is null then
    raise exception 'SQL127 needs SQL21, SQL63, SQL95, SQL96 and SQL108';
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

drop trigger if exists athlete_self_tests_guardian_gate on public.athlete_self_tests;
create trigger athlete_self_tests_guardian_gate before insert on public.athlete_self_tests
for each row execute function public.training_guardian_gate('athlete_id', 'birth_date');

drop trigger if exists run_logs_guardian_gate on public.run_logs;
create trigger run_logs_guardian_gate before insert on public.run_logs
for each row execute function public.training_guardian_gate('user_id', 'birth_date');

drop trigger if exists run_goals_guardian_gate on public.run_goals;
create trigger run_goals_guardian_gate before insert on public.run_goals
for each row execute function public.training_guardian_gate('user_id');

commit;
