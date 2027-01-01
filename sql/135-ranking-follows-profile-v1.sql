-- 135-ranking-follows-profile-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL120 (hidden_by_admin, player_ranks_select_public) and SQL121 (no open policy left).
-- Precheck: sql/135-ranking-follows-profile-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: a rank row carries a name, team and province, and SQL61 makes one only for a public profile. One
-- reading rule for both: whoever may read the profile may read its rank row. Everyone while the profile is
-- public; otherwise the athlete, an accepted guardian and admins. Opening the profile again shows the same row
-- with the same points; nothing is erased. Results, ratings, XP and badges are not touched.
--   * an account with no athlete profile counts as not public;
--   * a row that never had an account (an admin's) is shown as before;
--   * a row that loses its account is no longer shown: whoever it was about has left. An admin can link it again.
--
-- How: player_ranks.profile_private, set by two triggers and never by a person. The flag is on the rank
-- row, as hidden_by_admin is, so the ranking is still read from its own index with no join.
--   * a rank row that is made, or given to another account, reads that profile under a share lock: if the
--     profile is being changed at that moment the row waits for it, and the other way round;
--   * a rank row saved with the account it already has (an admin's edit, SQL35) asks nothing, so it cannot
--     stand in the way of a profile that is closing and waiting for the same row;
--   * a profile that is made, changed or deleted corrects its rank rows, by index, only where they differ.
-- One moment is left: a rank row made while that athlete's profile is being made for the first time may stay
-- hidden until the profile is next saved. It errs on the closed side.
-- Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.guardian_links') is null or to_regprocedure('public.player_ranks_follow_hold()') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.player_ranks'::regclass and attname = 'hidden_by_admin' and not attisdropped)
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_public') then
    raise exception 'SQL135 needs SQL21, SQL120 and SQL121';
  end if;
end;
$$;

alter table public.player_ranks add column if not exists profile_private boolean not null default false;
comment on column public.player_ranks.profile_private is 'The athlete profile behind this row is not public. Set by triggers only (sql/135).';

create or replace function public.player_ranks_follow_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_public boolean;
begin
  if tg_op = 'UPDATE' then
    if new.player_id is not distinct from old.player_id then return new; end if;
    if new.player_id is null then
      new.profile_private := true;
      return new;
    end if;
  elsif new.player_id is null then
    new.profile_private := false;
    return new;
  end if;
  select p.is_public into v_public from public.athlete_profiles p where p.user_id = new.player_id for share;
  new.profile_private := not coalesce(v_public, false);
  return new;
end;
$$;

create or replace function public.athlete_profiles_mark_ranks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_private boolean := true;
begin
  if tg_op = 'DELETE' then
    v_user := old.user_id;
  else
    v_user := new.user_id;
    v_private := not new.is_public;
  end if;
  update public.player_ranks r set profile_private = v_private
  where r.player_id = v_user and r.profile_private is distinct from v_private;
  return null;
end;
$$;

revoke all on function public.player_ranks_follow_profile() from public, anon, authenticated;
revoke all on function public.athlete_profiles_mark_ranks() from public, anon, authenticated;

drop trigger if exists player_ranks_follow_profile on public.player_ranks;
create trigger player_ranks_follow_profile before insert or update of player_id on public.player_ranks
for each row execute function public.player_ranks_follow_profile();

-- Every change, not only one that names is_public: another trigger may have closed the profile.
drop trigger if exists athlete_profiles_mark_ranks on public.athlete_profiles;
create trigger athlete_profiles_mark_ranks after insert or update or delete on public.athlete_profiles
for each row execute function public.athlete_profiles_mark_ranks();

-- The rows that are there already. One without an account keeps what it has.
update public.player_ranks r
set profile_private = not r.profile_private
where r.player_id is not null and r.profile_private
  = exists (select 1 from public.athlete_profiles p where p.user_id = r.player_id and p.is_public);

-- One policy for each way of reading: a visitor may not read guardian_links, which the second one asks.
-- The guardian's part is the rule of is_accepted_guardian_for (SQL21) written as a list: like the other
-- (select ...) parts it runs once for the whole query, where the function would run for every closed row.
drop policy if exists "player_ranks_select_public" on public.player_ranks;
create policy "player_ranks_select_public" on public.player_ranks for select to anon
using (not hidden_by_admin and not profile_private);

drop policy if exists "player_ranks_select_signed_in" on public.player_ranks;
create policy "player_ranks_select_signed_in" on public.player_ranks for select to authenticated
using (
  (not hidden_by_admin and not profile_private)
  or player_id = (select auth.uid())
  or (select public.is_admin())
  or player_id in (
    select g.athlete_id from public.guardian_links g
    where g.guardian_id = (select auth.uid()) and g.status = 'accepted' and g.consent_at is not null
  )
);

do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
      and policyname not in ('player_ranks_select_public', 'player_ranks_select_signed_in', 'Admin can manage ranks')
  ) then
    raise exception 'SQL135: another policy still decides who reads player_ranks';
  end if;
end;
$$;

commit;
