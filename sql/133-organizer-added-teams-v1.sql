-- 133-organizer-added-teams-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Precheck: sql/133-organizer-added-teams-precheck.sql. Postcheck: sql/133-organizer-added-teams-postcheck.sql.
-- Rollback: sql/133-organizer-added-teams-down.sql. Needs SQL78 and SQL132. Before or after its pull request is live.
--
-- Why (owner, 31 Dec 2026, T84, ADR-018 part 2): a team reached a tournament only through a coach with an account and
-- an athlete who had accepted, so an event whose coaches had not signed up yet could not be run.
-- What:
--   * teams.created_by, required since SQL100, may be empty: a team the organizer added by name. It has no coach, so it is in nobody's own teams.
--     It is always a tournament entry and never a draft. Nothing else about a team changes.
--   * save_added_team: the organizer of the tournament (or an admin) adds a team by name, confirmed at once, or corrects
--     the name of one added before. The page chooses the id, so a retry is the same team. It counts toward max_teams.
--     A name a submitted or confirmed team of the tournament already has is refused. Decided while it holds the
--     tournament's row, as submitting (SQL99) and recording (SQL132) do.
--   * remove_added_team: takes such a team out again while no fixture or result names it.
--   * keep_as_my_team (SQL78): a team with no coach is nobody's to keep.
--   * On the table itself a signed-in person may change a team's status only (the one thing a page changes there).
-- Safe to run twice.

begin;
set local lock_timeout = '2s';

do $$
declare
  v_keep text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.keep_as_my_team(uuid)'));
begin
  if to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)') is null
     or not exists (select 1 from pg_constraint where conrelid = 'public.teams'::regclass and conname = 'teams_kind_check') then
    raise exception 'SQL133 needs SQL78 and SQL132';
  end if;
  if v_keep is null or v_keep not in ('6fe60997', '868e0704') then
    raise exception 'SQL133: keep_as_my_team (%) is not the text this file replaces', v_keep;
  end if;
end;
$$;

alter table public.teams alter column created_by drop not null;
alter table public.teams drop constraint if exists teams_added_by_organizer_check;
alter table public.teams add constraint teams_added_by_organizer_check
  check (created_by is not null or (kind = 'entry' and status <> 'draft'));
comment on column public.teams.created_by is 'The coach whose team this is. Empty: the organizer added the team by name (sql/133).';

revoke update on public.teams from public, anon, authenticated;
grant update (status) on public.teams to authenticated;

create or replace function public.save_added_team(p_team_id uuid, p_tournament_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '[[:space:]]+', ' ', 'g');
  v_organizer uuid;
  v_max integer;
  v_team public.teams%rowtype;
  v_count integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_team_id is null then raise exception 'INVALID_TEAM' using errcode = '22023'; end if;
  if char_length(v_name) not between 2 and 80 or v_name ~ '[[:cntrl:]]' then
    raise exception 'INVALID_TEAM_NAME' using errcode = '22023';
  end if;

  -- From here to the end nobody else enters a team or records in this tournament.
  select organizer_id, max_teams into v_organizer, v_max from public.tournaments where id = p_tournament_id for update;
  if not found then raise exception 'TOURNAMENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.is_admin() and not (public.is_organizer() and v_organizer is not distinct from v_user) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;

  select * into v_team from public.teams where id = p_team_id for update;
  if found and (v_team.tournament_id is distinct from p_tournament_id or v_team.created_by is not null) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if v_team.id is not null and v_team.name = v_name then return p_team_id; end if;

  if exists (
    select 1 from public.teams
    where tournament_id = p_tournament_id and id <> p_team_id and status in ('pending', 'confirmed')
      and lower(regexp_replace(trim(name), '[[:space:]]+', ' ', 'g')) = lower(v_name)
  ) then
    raise exception 'TEAM_NAME_TAKEN' using errcode = '23505';
  end if;

  if v_team.id is not null then
    update public.teams set name = v_name where id = p_team_id;
    return p_team_id;
  end if;

  -- The places are counted as submit_tournament_team_safely counts them. No draw takes more than 256 teams.
  select count(1) into v_count from public.teams where tournament_id = p_tournament_id and status in ('pending', 'confirmed');
  if v_count >= v_max then raise exception 'TOURNAMENT_FULL' using errcode = 'P0001'; end if;
  if v_count >= 256 then raise exception 'TOO_MANY_TEAMS' using errcode = 'P0001'; end if;

  insert into public.teams (id, name, members, tournament_id, created_by, status, kind)
  values (p_team_id, v_name, '', p_tournament_id, null, 'confirmed', 'entry');
  return p_team_id;
end;
$$;

create or replace function public.remove_added_team(p_team_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tournament uuid;
  v_organizer uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select tournament_id into v_tournament from public.teams where id = p_team_id;
  if not found then return 'already_gone'; end if;
  -- The same row as recording a result and saving a draw: neither can name the team while it is taken out.
  select organizer_id into v_organizer from public.tournaments where id = v_tournament for update;
  if not public.is_admin() and not (public.is_organizer() and v_organizer is not distinct from v_user) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform 1 from public.teams where id = p_team_id and created_by is null for update;
  if not found then
    if not exists (select 1 from public.teams where id = p_team_id) then return 'already_gone'; end if;
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if exists (select 1 from public.match_results where team_a_id = p_team_id)
     or exists (select 1 from public.match_results where team_b_id = p_team_id) then
    raise exception 'TEAM_HAS_RESULTS' using errcode = '55000';
  end if;
  if exists (select 1 from public.tournament_fixtures where home_team_id = p_team_id)
     or exists (select 1 from public.tournament_fixtures where away_team_id = p_team_id) then
    raise exception 'TEAM_IN_DRAW' using errcode = '55000';
  end if;
  delete from public.teams where id = p_team_id;
  return 'deleted';
end;
$$;

create or replace function public.keep_as_my_team(p_team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_team public.teams%rowtype;
  v_club uuid;
  v_row record;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  v_team := (select x from public.teams x where id = p_team_id);
  if v_team.id is null or v_team.kind <> 'entry' or v_team.created_by is distinct from v_user then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('create_my_team:' || v_user::text, 0));
  select id into v_club from public.teams where kind = 'club' and created_by = v_user and source_team_id = p_team_id;
  if found then return v_club; end if;
  if (select count(1) from public.teams where created_by = v_user and kind = 'club') >= 20 then
    raise exception 'TOO_MANY_TEAMS' using errcode = '22023';
  end if;
  insert into public.teams (name, members, tournament_id, created_by, status, kind, source_team_id)
  values (v_team.name, '', null, v_user, 'draft', 'club', p_team_id)
  returning id into v_club;
  for v_row in select m.athlete_id from public.team_members m where m.team_id = p_team_id and m.status = 'accepted' loop
    insert into public.team_members (team_id, athlete_id, invited_by, status)
    values (v_club, v_row.athlete_id, v_user, 'pending');
    perform public.create_notification(v_row.athlete_id, 'team_invite', 'คุณได้รับคำเชิญเข้าทีม',
      'ทีม ' || v_team.name || ' เชิญคุณเข้าร่วมทีม', '/team-members',
      'team_invite:' || v_club::text || ':' || v_row.athlete_id::text);
  end loop;
  return v_club;
end;
$$;

revoke all on function public.save_added_team(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.remove_added_team(uuid) from public, anon, authenticated, service_role;
revoke all on function public.keep_as_my_team(uuid) from public, anon;
grant execute on function public.save_added_team(uuid, uuid, text) to authenticated;
grant execute on function public.remove_added_team(uuid) to authenticated;
grant execute on function public.keep_as_my_team(uuid) to authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.save_added_team(uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.remove_added_team(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.keep_as_my_team(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.save_added_team(uuid,uuid,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.remove_added_team(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.keep_as_my_team(uuid)', 'EXECUTE') then
    raise exception 'SQL133 function privileges are wrong';
  end if;
  if not has_column_privilege('authenticated', 'public.teams', 'status', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teams', 'created_by', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teams', 'name', 'UPDATE')
     or has_any_column_privilege('anon', 'public.teams', 'UPDATE') then
    raise exception 'SQL133: only the status of a team may be changed on the table';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
