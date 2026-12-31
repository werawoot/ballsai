-- 132-score-only-results-down.sql
-- INCIDENT USE ONLY, with the owner's approval, Staging first. Run as postgres. See docs/rollback-plan.md.
--
-- Takes away record_match_result and opens SQL60's and SQL61's functions to signed-in people again. The app then records results with athletes through SQL60 and SQL61 as before, without
-- the question about a repeat, and says that a score alone cannot be recorded yet. No result is lost.
-- What stays, on purpose: record_match_result_safely, the coach's notices, and that results and ratings are written only
-- by the functions, which is all that any page uses.
-- Safe to run twice.

begin;
set local lock_timeout = '2s';

drop function if exists public.record_match_result(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text, uuid);

do $$
begin
  if to_regprocedure('public.record_match_result_once(uuid,uuid,uuid,uuid,integer,integer,jsonb)') is null
     or to_regprocedure('public.record_match_result_first_rank(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text)') is null then
    raise exception 'SQL132 rollback: SQL60 or SQL61 is missing, results could not be recorded';
  end if;
end;
$$;

grant execute on function public.record_match_result_once(uuid, uuid, uuid, uuid, integer, integer, jsonb) to authenticated;
grant execute on function public.record_match_result_first_rank(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text) to authenticated;

notify pgrst, 'reload schema';

commit;
