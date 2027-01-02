-- 140-team-session-notices-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL70 and SQL75 (team_events), SQL120 (the kinds of notification). No saved row changes.
-- Precheck: sql/140-team-session-notices-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: a coach who made or cancelled a session told nobody. A family could go to a field where nobody was.
--   * a new session, and one that is cancelled, tells the team's accepted athletes and their accepted guardians (the same
--     people as an announcement, SQL71), but not whoever did it, and only while the session is still to come;
--   * within the same hour a person gets one bell per team for new sessions and one for cancelled ones: the next session
--     is added to it and it is unread again. So a month's plan is one bell, and nobody can be flooded;
--   * the same save or cancel sent again tells nobody again.
--
-- It is a trigger, so save_team_event and cancel_team_event stay as SQL75 has them, and create_notification is not used
-- because it never changes a bell that is there. Both functions lock the team first, so two coaches add to the same bell
-- one after the other.
-- It stops, changing nothing, when what it finds is not what it was written for. Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
declare
  v_kinds text := (select left(md5(pg_get_constraintdef(oid)), 8) from pg_constraint
                   where conname = 'notifications_notification_type_check' and conrelid = to_regclass('public.notifications'));
begin
  if to_regclass('public.team_events') is null or to_regclass('public.guardian_links') is null
     or to_regprocedure('public.lock_team_for_staff(uuid)') is null then
    raise exception 'SQL140 needs SQL21, SQL70 and SQL75';
  end if;
  if v_kinds is null or v_kinds not in ('f6c9a6aa', '25052bdc') then
    raise exception 'SQL140: the kinds of notification are not the ones this file was written for (%)', v_kinds;
  end if;
end;
$$;

alter table public.notifications drop constraint notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check
  check (notification_type in (
    'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
    'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
    'organizer_request', 'organizer_decision', 'tournament_closed', 'account_notice',
    'team_event_new', 'team_event_cancelled'
  ));

create or replace function public.notify_team_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cancelled boolean := tg_op = 'UPDATE';
  v_hour timestamptz := date_trunc('hour', now());
  v_kind text := case when v_cancelled then 'team_event_cancelled' else 'team_event_new' end;
  v_team text := (select t.name from public.teams t where t.id = new.team_id);
  v_count integer;
  v_when text;
  v_title text;
begin
  -- What this hour's bell is about: this session, and the others made (or cancelled) since the hour began.
  select count(*), string_agg(s.at, ', ' order by s.place) filter (where s.place <= 10)
    into v_count, v_when
  from (
    select row_number() over (order by e.starts_at, e.id) as place,
           (array['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'])[extract(dow from e.starts_at at time zone 'Asia/Bangkok')::integer + 1]
             || ' ' || to_char(e.starts_at at time zone 'Asia/Bangkok', 'FMDD/FMMM · HH24:MI') || ' น.' as at
    from public.team_events e
    where e.team_id = new.team_id and e.starts_at > now()
      and case when v_cancelled then e.cancelled_at >= v_hour else e.cancelled_at is null and e.created_at >= v_hour end
  ) s;
  v_title := 'ทีม ' || v_team || case when v_cancelled then ' ยกเลิกนัด' else ' มีนัดใหม่' end;
  if v_count = 1 then
    v_title := v_title || ': ' || new.title;
    v_when := v_when || coalesce(' · ' || new.location, '');
  else
    v_title := v_title || ' ' || v_count || ' นัด';
    if v_count > 10 then v_when := v_when || ' และอีก ' || (v_count - 10) || ' นัด'; end if;
  end if;

  insert into public.notifications (user_id, notification_type, title, body, href, source_key)
  select distinct on (who.user_id) who.user_id, v_kind, left(v_title, 160),
         v_when || case when v_cancelled then ' · ไม่ต้องไปแล้ว' else ' · กดตอบว่ามาได้ไหม' end,
         case when who.is_guardian then '/guardian#me-events' else '/team-members#me-events' end,
         v_kind || ':' || new.team_id::text || ':' || who.user_id::text || ':' || to_char(v_hour at time zone 'UTC', 'YYYYMMDDHH24')
  from (
    select tm.athlete_id as user_id, false as is_guardian
    from public.team_members tm
    where tm.team_id = new.team_id and tm.status = 'accepted'
    union all
    select gl.guardian_id, true
    from public.team_members tm
    join public.guardian_links gl on gl.athlete_id = tm.athlete_id and gl.status = 'accepted' and gl.consent_at is not null
    where tm.team_id = new.team_id and tm.status = 'accepted'
  ) who
  where who.user_id is distinct from auth.uid()
  order by who.user_id, who.is_guardian
  on conflict (source_key) do update
    set title = excluded.title, body = excluded.body, href = excluded.href, read_at = null, created_at = now();
  return null;
end;
$$;
revoke all on function public.notify_team_session() from public, anon, authenticated;

-- A save sent again updates the session it made, so only the first one is an insert.
drop trigger if exists team_events_notify_new on public.team_events;
create trigger team_events_notify_new after insert on public.team_events
for each row when (new.cancelled_at is null and new.starts_at > now())
execute function public.notify_team_session();

drop trigger if exists team_events_notify_cancelled on public.team_events;
create trigger team_events_notify_cancelled after update of cancelled_at on public.team_events
for each row when (old.cancelled_at is null and new.cancelled_at is not null and new.starts_at > now())
execute function public.notify_team_session();

do $$
begin
  if has_function_privilege('authenticated', 'public.notify_team_session()', 'execute')
     or has_function_privilege('anon', 'public.notify_team_session()', 'execute') then
    raise exception 'SQL140 privileges are wider than intended';
  end if;
end;
$$;

commit;
