-- Read-only postcheck for SQL128, the project you are on.
-- Expected: definer true, empty_search_path true, anyone_can_call false, all_gated true, fingerprint 16a1b226;
-- gates 6 where the self-tests table exists, else 5.
-- No backslash or asterisk, so it survives copy and paste from chat.

select p.prosecdef as definer,
       (p.proconfig = array['search_path=""']) as empty_search_path,
       (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')) as anyone_can_call,
       (select count(1) from pg_trigger t where t.tgfoid = p.oid and t.tgenabled = 'O') as gates,
       ((select count(1) from pg_trigger t where t.tgfoid = p.oid and t.tgenabled = 'O') = case when to_regclass('public.athlete_self_tests') is null then 5 else 6 end) as all_gated,
       left(md5(p.prosrc), 8) as fingerprint
from pg_proc p where p.oid = to_regprocedure('public.training_guardian_gate()');
