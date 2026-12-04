-- 122-app-mode-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL18 (team_members) and player_ranks.
-- Precheck: sql/122-app-mode-precheck.sql. Postcheck: sql/122-app-mode-postcheck.sql.
-- Rollback: sql/122-app-mode-down.sql.
--
-- Why (owner, 4 Dec 2026): DOENSAI opens as a training app first; an athlete moves to the
-- competition side when they want to, and the app's tabs change with it ("เข้ามาอยากให้เน้นไปที่
-- เป็นแอพออกกำลังกายก่อน แล้วค่อยปรับ ... อยากออกไปแข่งขันแล้วก็ค่อยเปลี่ยน uxui").
-- profiles.app_mode is 'training' (the default for everyone new) or 'compete'. It only chooses
-- which tabs the app shows: it grants nothing, publishes nothing and changes no privacy setting.
-- A public profile still needs a birth date and, for a minor, guardian consent (SQL guardian
-- consent trigger, unchanged). Each person changes only their own mode, through
-- set_my_app_mode; an athlete who already has a team or a rank starts in compete mode, so the
-- app they know does not change under them.
-- Nationwide (review, 4 Dec 2026): three short steps, so profiles (read by every page) is never
-- held long. 1) The column, with a constant default (no table rewrite, PostgreSQL 11+), and the
-- check NOT VALID (no scan), under a 5 s lock_timeout: it fails rather than queue behind a long
-- query. 2) The backfill, once only: it marks the column when done, so a re-run, or a later apply
-- on another project, never moves back to compete an athlete who chose training. It takes row
-- locks only, through two indexed lookups (team_members by athlete_id and status, player_ranks by
-- player_id). 3) VALIDATE, which does not block reads or writes. set_my_app_mode touches one row
-- by primary key and is idempotent: a repeated call leaves the same row.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.team_members') is null or to_regclass('public.player_ranks') is null then
    raise exception 'SQL122 needs team_members (SQL18) and player_ranks';
  end if;
end;
$$;

alter table public.profiles add column if not exists app_mode text not null default 'training';

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_app_mode_check') then
    alter table public.profiles add constraint profiles_app_mode_check check (app_mode in ('training', 'compete')) not valid;
  end if;
end;
$$;

create or replace function public.set_my_app_mode(p_mode text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('training', 'compete') then
    raise exception 'APP_MODE_INVALID' using errcode = '22023';
  end if;
  update public.profiles set app_mode = p_mode where id = v_user and app_mode is distinct from p_mode;
  if not found and not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;
  return p_mode;
end;
$$;
revoke all on function public.set_my_app_mode(text) from public, anon, authenticated;
grant execute on function public.set_my_app_mode(text) to authenticated;

commit;

-- Who already competes keeps the app they know. Once: the column's comment marks it done.
begin;
do $$
begin
  if col_description('public.profiles'::regclass, (select attnum from pg_attribute where attrelid = 'public.profiles'::regclass and attname = 'app_mode')) is null then
    update public.profiles p
    set app_mode = 'compete'
    where p.app_mode = 'training'
      and (exists (select 1 from public.team_members tm where tm.athlete_id = p.id and tm.status = 'accepted')
           or exists (select 1 from public.player_ranks r where r.player_id = p.id));
    comment on column public.profiles.app_mode is 'training or compete (sql/122); backfilled once from teams and ranks';
  end if;
end;
$$;
commit;

alter table public.profiles validate constraint profiles_app_mode_check;
