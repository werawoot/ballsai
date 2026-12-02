-- Rollback of SQL116, either project, as postgres. Removes admin_tournament_counts; nothing else.

begin;

drop function if exists public.admin_tournament_counts(uuid[]);

commit;
