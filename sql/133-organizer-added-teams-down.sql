-- 133-organizer-added-teams-down.sql
-- INCIDENT USE ONLY, with the owner's approval, Staging first. Run as postgres. See docs/rollback-plan.md.
--
-- Takes away adding, renaming and removing a team by name. The app then says that adding a team is not ready yet.
-- What stays, on purpose: teams already added (they may have fixtures and results), so created_by may still be empty;
-- keep_as_my_team as SQL133 left it; and that a signed-in person may change only a team's status on the table, which is all any page uses.
-- Safe to run twice.

begin;
set local lock_timeout = '2s';

drop function if exists public.save_added_team(uuid, uuid, text);
drop function if exists public.remove_added_team(uuid);

notify pgrst, 'reload schema';

commit;
