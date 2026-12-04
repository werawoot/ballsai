-- Rollback of SQL121, Production only (Staging never had the policy), as postgres. Puts back the old
-- read policy exactly as Production had it on 4 Dec 2026 and drops the trigger that hides new rank rows
-- of a hidden athlete; hidden athletes show in the rankings again. On Staging run only the first two
-- statements: Staging never had the old policy.

begin;
drop trigger if exists player_ranks_follow_hold on public.player_ranks;
drop function if exists public.player_ranks_follow_hold();
drop policy if exists "Anyone can view ranks" on public.player_ranks;
create policy "Anyone can view ranks" on public.player_ranks for select to public using (true);
commit;
