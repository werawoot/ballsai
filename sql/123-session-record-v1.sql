-- 123-session-record-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL63 (training_checkins).
-- Precheck: sql/123-session-record-precheck.sql. Postcheck: sql/123-session-record-postcheck.sql.
-- Rollback: sql/123-session-record-down.sql.
--
-- Why (owner, 7 Dec 2026, ADR-017 decision 9): a session records the real minutes trained, the
-- drills done and how hard it felt. The guided session (a timer per drill, skip and pause) now
-- knows the real time; training_checkins kept only drills_done.
-- Two nullable columns on training_checkins:
--   seconds_trained  the seconds the timer actually ran (skipped time is not counted), 0 to 4 h.
--   effort           how hard it felt, the athlete's own answer: 1 easy, 2 just right, 3 hard,
--                    4 very hard. Optional. A training-load answer, not a symptom: the app never
--                    asks about pain or injury (ADR-017 decision 13) and nothing here names one.
-- NULL means "not recorded": every check-in made before this file, and a later "log a forgotten
-- session". The app never shows a NULL as 0 minutes (AGENTS.md rule 8).
-- Who sees them: unchanged. The SQL63 policies already let the athlete, an accepted guardian and
-- an admin read their check-ins; the athlete inserts and deletes only their own. No update grant
-- (the app sends all three values in the one insert, so a retry is the same row, unique key
-- (enrollment_id, session_date)).
-- Nationwide: adding a nullable column without a default rewrites nothing (metadata only); the
-- checks are added NOT VALID (no scan) under a 5 s lock_timeout, then VALIDATE, which does not
-- block reads or writes. Re-running the file changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.training_checkins') is null then
    raise exception 'SQL123 needs training_checkins (SQL63)';
  end if;
end;
$$;

alter table public.training_checkins add column if not exists seconds_trained integer;
alter table public.training_checkins add column if not exists effort smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.training_checkins'::regclass and conname = 'training_checkins_seconds_trained_check') then
    alter table public.training_checkins add constraint training_checkins_seconds_trained_check
      check (seconds_trained is null or seconds_trained between 0 and 14400) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.training_checkins'::regclass and conname = 'training_checkins_effort_check') then
    alter table public.training_checkins add constraint training_checkins_effort_check
      check (effort is null or effort between 1 and 4) not valid;
  end if;
end;
$$;

comment on column public.training_checkins.seconds_trained is
  'SQL123: seconds the session timer actually ran; skipped time not counted. NULL = not recorded (before SQL123, or logged later).';
comment on column public.training_checkins.effort is
  'SQL123: how hard the session felt, the athlete''s own answer: 1 easy, 2 just right, 3 hard, 4 very hard. Optional. Never pain or injury.';

commit;

alter table public.training_checkins validate constraint training_checkins_seconds_trained_check;
alter table public.training_checkins validate constraint training_checkins_effort_check;
