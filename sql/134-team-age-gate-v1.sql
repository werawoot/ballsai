-- 134-team-age-gate-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL18 (team_members), SQL21 (guardian_links), SQL78 (own teams), SQL83 (join requests), SQL63 (training_today).
-- Precheck: sql/134-team-age-gate-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why (ADR-017 decisions 8 and 24): on a team a coach sees the athlete's name, position and birth year and
-- writes notes about them, so joining one follows the rule training already has. Asking to join a team, and
-- becoming a member of one in any way, needs
--   * a birth date on the athlete profile, and
--   * under 11, an accepted guardian link with its consent time (the proof SQL21 and SQL127 ask).
-- The athlete is told which of the two is missing. Anyone else (the coach who accepts) is told only that
-- this athlete cannot join yet.
-- Somebody already on the team, and a coach taking their own team to a tournament, are not asked again.
-- Members of today stay members: nothing already saved is changed, and declining, leaving and removing
-- are never refused. A birth date is what the person typed; this does not prove an age.
-- Nationwide: each join reads one profile, one athlete's links and teams, and at most one team, all by index.
-- Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.team_members') is null or to_regclass('public.guardian_links') is null
     or to_regclass('public.team_join_requests') is null or to_regprocedure('public.training_today()') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.teams'::regclass and attname = 'source_team_id' and not attisdropped) then
    raise exception 'SQL134 needs SQL18, SQL21, SQL63, SQL78 and SQL83';
  end if;
end;
$$;

create or replace function public.team_age_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_self boolean := new.athlete_id is not distinct from auth.uid();
  v_born date;
  v_missing text;
begin
  if tg_table_name = 'team_members' then
    if new.status is distinct from 'accepted' then return new; end if;
    if tg_op = 'UPDATE' then
      if old.status = 'accepted' and old.athlete_id = new.athlete_id and old.team_id = new.team_id then return new; end if;
    elsif exists (select 1 from public.team_members m
                  where m.athlete_id = new.athlete_id and m.status = 'accepted'
                    and (m.team_id = new.team_id or m.team_id = (select t.source_team_id from public.teams t where t.id = new.team_id and t.kind = 'entry'))) then
      return new;
    end if;
  end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = new.athlete_id;
  if v_born is null then
    v_missing := 'TEAM_BIRTH_DATE_REQUIRED';
  elsif v_born > (public.training_today() - interval '11 years')::date
     and not exists (select 1 from public.guardian_links g
                     where g.athlete_id = new.athlete_id and g.status = 'accepted' and g.consent_at is not null) then
    v_missing := 'TEAM_GUARDIAN_REQUIRED';
  end if;
  if v_missing is null then return new; end if;
  raise exception using errcode = 'P0001', message = case when v_self then v_missing else 'TEAM_ATHLETE_NOT_READY' end;
end;
$$;

revoke all on function public.team_age_gate() from public, anon, authenticated;

drop trigger if exists team_join_requests_age_gate on public.team_join_requests;
create trigger team_join_requests_age_gate before insert on public.team_join_requests
for each row execute function public.team_age_gate();

drop trigger if exists team_members_age_gate on public.team_members;
create trigger team_members_age_gate before insert or update of status, athlete_id, team_id on public.team_members
for each row execute function public.team_age_gate();

commit;
