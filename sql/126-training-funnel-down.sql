-- Rollback of SQL126, as postgres, on the project it was applied to. Removes one read-only
-- function; no data is touched. /admin/training then says SQL126 is needed.

begin;
drop function if exists public.admin_training_funnel(integer);
commit;
