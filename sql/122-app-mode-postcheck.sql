-- Read-only postcheck for SQL122, the project you are on.
-- Expected: set_my_app_mode fp c15abb5a (the sandbox's), definer true, callable_signed_out false,
-- callable_users true; column app_mode text, not null, default 'training'; check_constraint 1;
-- modes lists only training and compete.
-- No backslash or asterisk, so it survives copy and paste from chat.

select p.proname, left(md5(p.prosrc), 8) as fp, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as callable_signed_out,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as callable_users,
       (select data_type || ' ' || is_nullable || ' ' || column_default from information_schema.columns
         where table_schema = 'public' and table_name = 'profiles' and column_name = 'app_mode') as column_shape,
       (select count(1) from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_app_mode_check') as check_constraint,
       (select json_object_agg(app_mode, n) from (select app_mode, count(1) as n from public.profiles group by app_mode) m) as modes
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'set_my_app_mode';
