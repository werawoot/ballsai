-- 132-score-only-results-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Precheck: sql/132-score-only-results-precheck.sql. Postcheck: sql/132-score-only-results-postcheck.sql.
-- Rollback: sql/132-score-only-results-down.sql. Needs SQL56, 60, 61, 65 and 88. Apply after its pull request is live.
--
-- Why (owner, 31 Dec 2026, T84, ADR-018 part 1): an organizer could not record a match unless an athlete with
-- an account was named, so a day whose athletes had not joined yet could not be run.
-- What:
--   * record_match_result: the one way to record from now on; the three functions under it are no longer called from outside. It takes a list of athletes that may be empty. If
--     the same two teams already have a result in the last 3 hours it stops with REPEAT_MATCH, unless the caller names
--     that very result as seen (p_seen_result_id). It decides while it holds the tournament's row, so of two people
--     recording the same match at the same moment one records and the other is asked. The same request id still
--     returns the first result (SQL60) and is never asked about itself.
--   * record_match_result_safely, one text for both projects (they differed): an empty list is allowed; both teams must
--     be confirmed; an account without a role, or a tournament without an organizer, is refused; named goals cannot
--     exceed the score; a missing rating row is made here. Ratings, XP and badges change only for named athletes, as before.
--     The table's own trigger still checks that each of them is on the roster.
--   * Results, performances, ratings and rating events are written only by the functions. No page writes them directly.
--   * The coach's notices of a result and of a cancelled one speak of the named athletes only: a score alone rates nobody.
-- Safe to run twice.

begin;
set local lock_timeout = '2s';

do $$
declare
  v_record text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.record_match_result_safely(uuid,uuid,uuid,integer,integer,jsonb)'));
  v_notice text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.notify_match_result_created()'));
  v_voided text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.notify_match_result_voided()'));
begin
  if to_regprocedure('public.record_match_result_once(uuid,uuid,uuid,uuid,integer,integer,jsonb)') is null
     or to_regprocedure('public.record_match_result_first_rank(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text)') is null
     or to_regprocedure('public.void_match_result_safely(uuid)') is null
     or to_regclass('public.match_results_tournament_created_idx') is null
     or not exists (select 1 from pg_trigger where tgname = 'match_performance_roster_guard' and tgrelid = 'public.match_player_performances'::regclass and tgenabled = 'O') then
    raise exception 'SQL132 needs SQL60, SQL61, SQL65, the index match_results_tournament_created_idx and the roster guard';
  end if;
  -- The text on Production, the one on Staging, and this file's own: anything else was changed by hand, so read it first.
  if v_record is null or v_record not in ('7033ac83', '58e1369e', '8422eee8') or v_notice is null or v_notice not in ('566772af', '8c02220a')
     or v_voided is null or v_voided not in ('f4c7d056', 'cf0b4916') then
    raise exception 'SQL132: record_match_result_safely (%), notify_match_result_created (%) or notify_match_result_voided (%) is not the text this file replaces', v_record, v_notice, v_voided;
  end if;
end;
$$;

create or replace function public.record_match_result_safely(
  p_tournament_id uuid,
  p_team_a_id uuid,
  p_team_b_id uuid,
  p_team_a_score integer,
  p_team_b_score integer,
  p_performances jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_organizer_id uuid;
  v_match_id uuid;
  v_item jsonb;
  v_rating public.player_ratings%rowtype;
  v_rank public.player_ranks%rowtype;
  v_player_rank_id uuid;
  v_team_id uuid;
  v_result text;
  v_rating_before integer;
  v_rating_after integer;
  v_rating_change integer;
  v_match_change integer;
  v_performance_bonus integer;
  v_opponent_rating integer;
  v_goals integer;
  v_assists integer;
  v_clean_sheet boolean;
  v_mvp boolean;
  v_save_percentage numeric(5,2);
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select role into v_role from public.profiles where id = v_user_id;
  select organizer_id into v_organizer_id
  from public.tournaments
  where id = p_tournament_id
  for update;

  if not found then
    raise exception 'TOURNAMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if coalesce(v_role, '') not in ('organizer', 'admin') or (v_role <> 'admin' and v_organizer_id is distinct from v_user_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- An empty list of athletes is a score by itself. A missing one is a mistake.
  if p_team_a_id is null or p_team_b_id is null or p_team_a_id = p_team_b_id
     or coalesce(p_team_a_score, -1) < 0 or coalesce(p_team_b_score, -1) < 0
     or coalesce(jsonb_typeof(p_performances), '') <> 'array' then
    raise exception 'INVALID_MATCH_DATA' using errcode = '22023';
  end if;
  if (
    select count(*) from public.teams
    where id in (p_team_a_id, p_team_b_id) and tournament_id = p_tournament_id and status = 'confirmed'
  ) <> 2 then
    raise exception 'INVALID_TEAMS' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_performances) item
    group by item->>'teamId'
    having sum(coalesce((item->>'goals')::integer, 0))
      > case when (item->>'teamId')::uuid = p_team_a_id then p_team_a_score else p_team_b_score end
  ) then
    raise exception 'GOALS_OVER_SCORE' using errcode = '22023';
  end if;

  insert into public.match_results (
    tournament_id, team_a_id, team_b_id, team_a_score, team_b_score, created_by
  ) values (
    p_tournament_id, p_team_a_id, p_team_b_id, p_team_a_score, p_team_b_score, v_user_id
  ) returning id into v_match_id;

  for v_item in select value from jsonb_array_elements(p_performances) loop
    v_player_rank_id := (v_item->>'playerRankId')::uuid;
    v_team_id := (v_item->>'teamId')::uuid;
    v_result := v_item->>'result';
    v_rating_before := (v_item->>'ratingBefore')::integer;
    v_rating_after := (v_item->>'ratingAfter')::integer;
    v_rating_change := (v_item->>'ratingChange')::integer;
    v_match_change := (v_item->>'matchChange')::integer;
    v_performance_bonus := (v_item->>'performanceBonus')::integer;
    v_opponent_rating := (v_item->>'opponentRating')::integer;
    v_goals := coalesce((v_item->>'goals')::integer, 0);
    v_assists := coalesce((v_item->>'assists')::integer, 0);
    v_clean_sheet := coalesce((v_item->>'cleanSheet')::boolean, false);
    v_mvp := coalesce((v_item->>'mvp')::boolean, false);
    v_save_percentage := nullif(v_item->>'savePercentage', '')::numeric(5,2);

    if v_team_id not in (p_team_a_id, p_team_b_id)
      or v_result not in ('win', 'draw', 'loss')
      or v_rating_after not between 0 and 3000
      or v_opponent_rating not between 0 and 3000
      or v_goals < 0 or v_assists < 0 then
      raise exception 'INVALID_PERFORMANCE_DATA' using errcode = '22023';
    end if;

    select * into v_rank from public.player_ranks where id = v_player_rank_id;
    if not found then
      raise exception 'PLAYER_NOT_FOUND' using errcode = 'P0002';
    end if;

    -- A rank row an admin made may have no rating row yet. The app used to add it, before anything was confirmed.
    insert into public.player_ratings (player_id, player_rank_id, sport, season, power_rating)
    values (v_rank.player_id, v_rank.id, v_rank.sport, v_rank.season, greatest(0, least(3000, coalesce(v_rank.pts, 1000))))
    on conflict (player_rank_id, sport, season) do nothing;

    select * into v_rating
    from public.player_ratings
    where player_rank_id = v_player_rank_id and sport = v_rank.sport and season = v_rank.season
    for update;
    if not found then
      raise exception 'RATING_NOT_FOUND' using errcode = 'P0002';
    end if;
    if v_rating.power_rating <> v_rating_before then
      raise exception 'RATING_CHANGED' using errcode = '40001';
    end if;

    update public.player_ratings set
      power_rating = v_rating_after,
      matches_played = v_rating.matches_played + 1,
      wins = v_rating.wins + case when v_result = 'win' then 1 else 0 end,
      draws = v_rating.draws + case when v_result = 'draw' then 1 else 0 end,
      losses = v_rating.losses + case when v_result = 'loss' then 1 else 0 end,
      goals = v_rating.goals + v_goals,
      assists = v_rating.assists + v_assists,
      clean_sheets = v_rating.clean_sheets + case when v_clean_sheet then 1 else 0 end,
      mvps = v_rating.mvps + case when v_mvp then 1 else 0 end,
      last_rating_change = v_rating_change,
      updated_at = now()
    where id = v_rating.id;

    update public.player_ranks set
      pts = v_rating_after,
      ovr = greatest(40, least(99, round(40 + (v_rating_after::numeric / 3000) * 59)::integer)),
      rank_change = v_rating_change
    where id = v_player_rank_id;

    insert into public.rating_events (
      player_rating_id, sport, match_id, result, opponent_rating, rating_before,
      rating_after, rating_change, match_change, performance_bonus, goals, assists,
      clean_sheet, mvp, save_percentage, created_by
    ) values (
      v_rating.id, v_rank.sport, v_match_id, v_result, v_opponent_rating, v_rating_before,
      v_rating_after, v_rating_change, v_match_change, v_performance_bonus, v_goals, v_assists,
      v_clean_sheet, v_mvp, v_save_percentage, v_user_id
    );

    insert into public.match_player_performances (
      match_result_id, player_rank_id, team_id, result, rating_before, rating_after,
      rating_change, goals, assists, clean_sheet, mvp, save_percentage
    ) values (
      v_match_id, v_player_rank_id, v_team_id, v_result, v_rating_before, v_rating_after,
      v_rating_change, v_goals, v_assists, v_clean_sheet, v_mvp, v_save_percentage
    );
  end loop;

  return v_match_id;
end;
$$;

create or replace function public.record_match_result(
  p_request_id uuid,
  p_tournament_id uuid,
  p_team_a_id uuid,
  p_team_b_id uuid,
  p_team_a_score integer,
  p_team_b_score integer,
  p_performances jsonb,
  p_sport text,
  p_season text,
  p_seen_result_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_organizer uuid;
  v_repeat uuid;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  select role into v_role from public.profiles where id = v_user;
  select organizer_id into v_organizer from public.tournaments where id = p_tournament_id;
  if not found then
    raise exception 'TOURNAMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if coalesce(v_role, '') not in ('organizer', 'admin') or (v_role <> 'admin' and v_organizer is distinct from v_user) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- From here to the end of the transaction nobody else records in this tournament.
  perform 1 from public.tournaments where id = p_tournament_id for update;

  -- A retry of a submission that was recorded goes on: SQL60 returns its result.
  if not exists (select 1 from public.match_result_submissions where request_id = p_request_id) then
    select id into v_repeat from public.match_results
    where tournament_id = p_tournament_id and status = 'confirmed' and created_at > now() - interval '3 hours'
      and ((team_a_id = p_team_a_id and team_b_id = p_team_b_id) or (team_a_id = p_team_b_id and team_b_id = p_team_a_id))
    order by created_at desc, id desc
    limit 1;
    if v_repeat is distinct from p_seen_result_id and v_repeat is not null then
      raise exception 'REPEAT_MATCH' using errcode = 'P0001';
    end if;
  end if;

  return public.record_match_result_first_rank(
    p_request_id, p_tournament_id, p_team_a_id, p_team_b_id, p_team_a_score, p_team_b_score, p_performances, p_sport, p_season
  );
end;
$$;

revoke all on function public.record_match_result(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.record_match_result(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text, uuid) to authenticated;
-- The steps under it run as their owner, inside it. Called alone they would skip the question about a repeat.
revoke all on function public.record_match_result_first_rank(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.record_match_result_once(uuid, uuid, uuid, uuid, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.record_match_result_safely(uuid, uuid, uuid, integer, integer, jsonb) from public, anon, authenticated;

create or replace function public.notify_match_result_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_line text;
begin
  if new.status <> 'confirmed' then return new; end if;
  v_line := public.match_score_line(new.id);
  for v_owner in
    select distinct t.created_by from public.teams t
    where t.id in (new.team_a_id, new.team_b_id) and t.created_by is not null
  loop
    perform public.create_notification(v_owner, 'match_result', left('ผลแข่ง ' || coalesce(v_line, ''), 160),
      'ผู้จัดยืนยันผลแล้ว คะแนนฝีมือเปลี่ยนเฉพาะนักกีฬาที่ผู้จัดใส่ชื่อในนัดนี้', '/dashboard/results',
      'match_result:' || new.id::text || ':' || v_owner::text);
  end loop;
  return new;
end;
$$;

create or replace function public.notify_match_result_voided()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line text := public.match_score_line(new.id);
  v_athlete uuid;
  v_owner uuid;
begin
  if not (old.status = 'confirmed' and new.status = 'void') then return new; end if;
  for v_athlete in
    select distinct r.player_id
    from public.match_player_performances p
    join public.player_ranks r on r.id = p.player_rank_id
    where p.match_result_id = new.id and r.player_id is not null
  loop
    perform public.notify_athlete_family(v_athlete, 'match_result', 'ผลแข่งถูกยกเลิก: ' || coalesce(v_line, ''),
      'ผู้จัดยกเลิกผลนัดนี้ คะแนนฝีมือกลับเป็นค่าก่อนแข่ง แต้มและเหรียญที่ได้จากนัดนี้ถูกปรับตาม', '/career',
      'match_void:' || new.id::text, null, null);
  end loop;
  for v_owner in
    select distinct t.created_by from public.teams t
    where t.id in (new.team_a_id, new.team_b_id) and t.created_by is not null
  loop
    perform public.create_notification(v_owner, 'match_result', left('ผลแข่งถูกยกเลิก: ' || coalesce(v_line, ''), 160),
      'ผู้จัดยกเลิกผลนัดนี้ คะแนนฝีมือของนักกีฬาที่มีชื่อในผลนี้กลับเป็นค่าก่อนแข่ง', '/dashboard/results',
      'match_void:' || new.id::text || ':owner:' || v_owner::text);
  end loop;
  return new;
end;
$$;

drop policy if exists match_results_organizer_write on public.match_results;
drop policy if exists match_player_performances_organizer_write on public.match_player_performances;
drop policy if exists player_ratings_admin_write on public.player_ratings;
drop policy if exists rating_events_admin_write on public.rating_events;
revoke insert, update, delete, truncate on public.match_results, public.match_player_performances, public.player_ratings, public.rating_events from public, anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['match_results', 'match_player_performances', 'player_ratings', 'rating_events'] loop
    if has_table_privilege('authenticated', 'public.' || v_table, 'INSERT, UPDATE, DELETE, TRUNCATE') or has_table_privilege('anon', 'public.' || v_table, 'INSERT, UPDATE, DELETE, TRUNCATE') then
      raise exception 'SQL132: % can still be written directly', v_table;
    end if;
    if not has_table_privilege('authenticated', 'public.' || v_table, 'SELECT') or not has_table_privilege('anon', 'public.' || v_table, 'SELECT')
       or (select count(1) from pg_policies where schemaname = 'public' and tablename = v_table and cmd = 'SELECT') <> 1
       or (select count(1) from pg_policies where schemaname = 'public' and tablename = v_table) <> 1 then
      raise exception 'SQL132: % should have its read rule and no other', v_table;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_match_result_first_rank(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_match_result_once(uuid,uuid,uuid,uuid,integer,integer,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.record_match_result_safely(uuid,uuid,uuid,integer,integer,jsonb)', 'EXECUTE') then
    raise exception 'SQL132 function privileges are wrong';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
