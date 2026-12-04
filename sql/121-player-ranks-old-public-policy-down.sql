-- Rollback of SQL121, Production only (Staging never had the policy), as postgres. Puts back the old
-- read policy exactly as Production had it on 4 Dec 2026; hidden athletes show in the rankings again.

begin;
drop policy if exists "Anyone can view ranks" on public.player_ranks;
create policy "Anyone can view ranks" on public.player_ranks for select to public using (true);
commit;
