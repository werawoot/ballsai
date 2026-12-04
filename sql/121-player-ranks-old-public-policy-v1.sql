-- 121-player-ranks-old-public-policy-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL120 (player_ranks.hidden_by_admin and the policy player_ranks_select_public).
-- Precheck: sql/121-player-ranks-old-public-policy-precheck.sql.
-- Rollback: sql/121-player-ranks-old-public-policy-down.sql.
--
-- Why (found 4 Dec 2026, Production precheck of SQL120): Production's player_ranks has an older
-- read policy, "Anyone can view ranks" (to public, using true), from before supabase-rls.sql named
-- it player_ranks_select_public. Staging does not have it. Policies that permit are combined with
-- OR, so while it stays, an athlete an admin hid (SQL120) still shows on /ranking, /players and the
-- home page. This drops it; SQL120's player_ranks_select_public then decides who reads a rank row:
-- anyone, except rows an admin hid, which only the athlete and admins see. "Admin can manage ranks"
-- (admins only) stays. The file refuses to finish if any other policy still lets anyone read every
-- row, so a third old name cannot hide the same problem.
-- And (review, 4 Dec 2026): a rank row made after the hide (an admin's /admin/create, or any other
-- insert) starts hidden too, so a new row cannot bring a hidden athlete back to the rankings.
-- Known effect, from SQL120's design, live on Production once this lands: while an athlete is
-- hidden, an organizer cannot see their rank row, so their match results cannot be recorded or
-- linked until an admin unhides them (as for a private profile today).

begin;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'player_ranks' and column_name = 'hidden_by_admin')
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_public') then
    raise exception 'SQL121 needs SQL120';
  end if;
end;
$$;

drop policy if exists "Anyone can view ranks" on public.player_ranks;

create or replace function public.player_ranks_follow_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.player_id is not null
     and exists (select 1 from public.athlete_profile_holds h where h.user_id = new.player_id) then
    new.hidden_by_admin := true;
  end if;
  return new;
end;
$$;
revoke all on function public.player_ranks_follow_hold() from public, anon, authenticated;
drop trigger if exists player_ranks_follow_hold on public.player_ranks;
create trigger player_ranks_follow_hold
before insert or update of player_id on public.player_ranks
for each row execute function public.player_ranks_follow_hold();

do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE'
      and cmd in ('SELECT', 'ALL') and btrim(qual) = 'true'
  ) then
    raise exception 'SQL121: another policy still lets anyone read every player_ranks row';
  end if;
end;
$$;

commit;
