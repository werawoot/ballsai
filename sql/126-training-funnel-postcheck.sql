-- Read-only postcheck for SQL126, the project you are on.
-- Expected: definer true, read_only true, empty_search_path true, signed_out_can_call false,
-- users_can_call true (the function itself refuses anyone who is not an admin).
-- No backslash or asterisk, so it survives copy and paste from chat.

select p.prosecdef as definer,
       (p.provolatile = 's') as read_only,
       (p.proconfig = array['search_path=""']) as empty_search_path,
       has_function_privilege('anon', p.oid, 'EXECUTE') as signed_out_can_call,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as users_can_call,
       left(md5(p.prosrc), 8) as fingerprint
from pg_proc p where p.oid = to_regprocedure('public.admin_training_funnel(integer)');
