-- 144-young-health-records-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL58 (column grants, my_athlete_private), 63 and 123 (sessions, effort), 107 (my_profile_home), 108 and 127 or 128 (runs).
-- Works with or without SQL96 (self-tests) and SQL138 (consents). Run it AGAIN, unchanged, after SQL96 or SQL130 is applied to the
-- same project, or SQL130 is rolled back: 96 brings a table that needs the rule, 130 and its rollback (107's too) bring back a
-- my_profile_home that reads the height from the table, and /profile fails until this file has run.
-- Precheck: sql/144-young-health-records-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why (owner, 2 Jan 2027, phase 1): until the words a guardian agrees to are approved, the app keeps no health record of anyone
-- under 20, or of anyone whose birth date is not known. Training days, drills done and minutes stay as they are.
--   1. Under 20 or no birth date: how hard a session felt and the height are saved as empty; a self-test, a run and a
--      weekly running goal are refused. Someone with no athlete profile (a coach who runs) is asked for a birth date too.
--      Effort and height are left to SQL138 while a version of its consents is on. When a birth date changes to under 20, what may
--      not be kept is deleted. What is already there is deleted here: the precheck counts it, and it cannot be brought back.
--   2. terms_acceptances: who accepted which terms and privacy notice, and when, from the box ticked at sign-in.
--   3. The height is no longer readable from a public profile, by anyone: the athlete reads their own through my_athlete_height().
-- Before a row is refused only its owner is told why (as SQL127). Each write reads one profile by its key.
-- Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.training_today()') is null or to_regprocedure('public.my_athlete_private()') is null
     or to_regprocedure('public.my_profile_home(text,text)') is null or to_regprocedure('public.training_guardian_gate()') is null
     or to_regclass('public.run_logs') is null or to_regclass('public.run_goals') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort') then
    raise exception 'SQL144 needs SQL58, 63, 107, 108, 123 and 127 or 128';
  end if;
  if has_table_privilege('anon', 'public.athlete_profiles', 'SELECT') or has_table_privilege('authenticated', 'public.athlete_profiles', 'SELECT') then
    raise exception 'SQL144 expects SQL58: SELECT on athlete_profiles granted column by column';
  end if;
end;
$$;

-- 1. Under 20, or no birth date.

create or replace function public.health_record_adult(p_birth_date date)
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(p_birth_date <= (public.training_today() - interval '20 years')::date, false) $$;

-- Is a version of SQL138's consents on? Then effort and height are its to decide. False where SQL138 is not applied.
create or replace function public.health_consents_on()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_on boolean := false;
begin
  if to_regprocedure('public.consent_version_now()') is not null then
    execute 'select public.consent_version_now() is not null' into v_on;
  end if;
  return v_on;
end;
$$;

-- The session is saved; how hard it felt is not.
create or replace function public.training_checkins_young_health()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_born date;
begin
  if public.health_consents_on() then return new; end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = new.athlete_id for share;
  if not public.health_record_adult(v_born) then new.effort := null; end if;
  return new;
end;
$$;

create or replace function public.athlete_profiles_young_health()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.health_record_adult(new.birth_date) and not public.health_consents_on() then new.height_cm := null; end if;
  return new;
end;
$$;

-- A self-test, a run or a running goal. Argument 1: the column holding the person. Runs after SQL127's gate (triggers run by name).
create or replace function public.health_record_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_born date;
begin
  -- A write for someone else is left to RLS, so the answer never tells another person's age.
  if auth.uid() is not null and v_person is distinct from auth.uid() then return new; end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = v_person for share;
  if v_born is null then raise exception 'TRAINING_BIRTH_DATE_REQUIRED' using errcode = 'P0001'; end if;
  if not public.health_record_adult(v_born) then raise exception 'HEALTH_RECORD_ADULTS_ONLY' using errcode = 'P0001'; end if;
  return new;
end;
$$;

-- A birth date that says under 20, or is taken away, takes the records with it. A write in flight holds the profile row, so this
-- either waits for it and deletes it, or is seen by it.
create or replace function public.athlete_profiles_young_health_settle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.health_record_adult(new.birth_date) then return null; end if;
  delete from public.run_logs where user_id = new.user_id;
  delete from public.run_goals where user_id = new.user_id;
  if to_regclass('public.athlete_self_tests') is not null then
    delete from public.athlete_self_tests where athlete_id = new.user_id;
  end if;
  if not public.health_consents_on() then
    update public.training_checkins set effort = null where athlete_id = new.user_id and effort is not null;
  end if;
  return null;
end;
$$;

drop trigger if exists training_checkins_young_health on public.training_checkins;
create trigger training_checkins_young_health before insert or update of effort on public.training_checkins
for each row when (new.effort is not null) execute function public.training_checkins_young_health();

drop trigger if exists athlete_profiles_young_health on public.athlete_profiles;
create trigger athlete_profiles_young_health before insert or update of birth_date, height_cm on public.athlete_profiles
for each row when (new.height_cm is not null) execute function public.athlete_profiles_young_health();

drop trigger if exists athlete_profiles_young_health_settle on public.athlete_profiles;
create trigger athlete_profiles_young_health_settle after update of birth_date on public.athlete_profiles
for each row when (new.birth_date is distinct from old.birth_date) execute function public.athlete_profiles_young_health_settle();

drop trigger if exists run_logs_health_record_gate on public.run_logs;
create trigger run_logs_health_record_gate before insert or update on public.run_logs
for each row execute function public.health_record_gate('user_id');
drop trigger if exists run_goals_health_record_gate on public.run_goals;
create trigger run_goals_health_record_gate before insert or update on public.run_goals
for each row execute function public.health_record_gate('user_id');

-- What is there already. The triggers above hold the tables, so nothing slips in between.
do $$
begin
  if to_regclass('public.athlete_self_tests') is not null then
    drop trigger if exists athlete_self_tests_health_record_gate on public.athlete_self_tests;
    create trigger athlete_self_tests_health_record_gate before insert or update on public.athlete_self_tests
    for each row execute function public.health_record_gate('athlete_id');
    delete from public.athlete_self_tests s where not exists (
      select 1 from public.athlete_profiles p where p.user_id = s.athlete_id and public.health_record_adult(p.birth_date));
  end if;
  delete from public.run_logs r where not exists (
    select 1 from public.athlete_profiles p where p.user_id = r.user_id and public.health_record_adult(p.birth_date));
  delete from public.run_goals g where not exists (
    select 1 from public.athlete_profiles p where p.user_id = g.user_id and public.health_record_adult(p.birth_date));
  if not public.health_consents_on() then
    update public.training_checkins c set effort = null where c.effort is not null and not exists (
      select 1 from public.athlete_profiles p where p.user_id = c.athlete_id and public.health_record_adult(p.birth_date));
    update public.athlete_profiles p set height_cm = null where p.height_cm is not null and not public.health_record_adult(p.birth_date);
  end if;
end;
$$;

-- 2. Who accepted which words, and when. The two versions are the dates printed on the two pages (lib/terms-version.ts). The row
-- goes with the account; an account SQL119 can only lock keeps it, as the record of what was agreed.

create table if not exists public.terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version date not null,
  privacy_version date not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version, privacy_version)
);
comment on table public.terms_acceptances is 'SQL144: the box ticked at sign-in. One row per person and pair of versions, the first time. Written only by accept_terms.';
alter table public.terms_acceptances enable row level security;
drop policy if exists terms_acceptances_select on public.terms_acceptances;
create policy terms_acceptances_select on public.terms_acceptances for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.terms_acceptances from public, anon, authenticated;
grant select on public.terms_acceptances to authenticated;

-- Signing in again, or a retry, keeps the first time. The time is the database's.
create or replace function public.accept_terms(p_terms date, p_privacy date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_terms is null or p_privacy is null or least(p_terms, p_privacy) < date '2026-01-01'
     or greatest(p_terms, p_privacy) > public.training_today()
     or (select count(1) from public.terms_acceptances a where a.user_id = v_me) >= 50 then
    raise exception 'TERMS_VERSION_INVALID' using errcode = '22023';
  end if;
  insert into public.terms_acceptances (user_id, terms_version, privacy_version) values (v_me, p_terms, p_privacy)
  on conflict (user_id, terms_version, privacy_version) do nothing;
end;
$$;

-- 3. The height is the athlete's own.

create or replace function public.my_athlete_height()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$ select p.height_cm::smallint from public.athlete_profiles p where p.user_id = (select auth.uid()) $$;

do $$
declare
  v_home text := pg_get_functiondef(to_regprocedure('public.my_profile_home(text,text)'));
begin
  -- The same function in both projects but for its days (SQL107, SQL130), so only this one column of it is replaced.
  if position('ap.height_cm' in v_home) > 0 then
    execute replace(v_home, 'ap.height_cm', 'public.my_athlete_height() as height_cm');
  end if;
end;
$$;
revoke select (height_cm) on public.athlete_profiles from public, anon, authenticated;

revoke all on function public.health_record_adult(date), public.health_consents_on(), public.training_checkins_young_health(), public.athlete_profiles_young_health(),
  public.athlete_profiles_young_health_settle(), public.health_record_gate() from public, anon, authenticated;
revoke all on function public.accept_terms(date, date), public.my_athlete_height() from public, anon;
grant execute on function public.accept_terms(date, date), public.my_athlete_height() to authenticated;

notify pgrst, 'reload schema';

commit;
