-- Read-only postcheck for SQL123, the project you are on.
-- Expected: seconds_trained integer YES, effort smallint YES; both checks present and validated
-- (convalidated true); users_can_insert true, users_can_update false, signed_out_can_read false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select data_type || ' ' || is_nullable from information_schema.columns
         where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'seconds_trained') as seconds_trained,
       (select data_type || ' ' || is_nullable from information_schema.columns
         where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort') as effort,
       (select json_object_agg(conname, convalidated) from pg_constraint
         where conrelid = 'public.training_checkins'::regclass
           and conname in ('training_checkins_seconds_trained_check', 'training_checkins_effort_check')) as checks,
       has_table_privilege('authenticated', 'public.training_checkins', 'INSERT') as users_can_insert,
       has_table_privilege('authenticated', 'public.training_checkins', 'UPDATE') as users_can_update,
       has_table_privilege('anon', 'public.training_checkins', 'SELECT') as signed_out_can_read;
