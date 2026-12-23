-- Read-only precheck for SQL126, the project you are on.
-- Before: needs_ok true, created_at_index true, function_ready false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.training_checkins') is not null and to_regclass('public.training_enrollments') is not null
        and to_regclass('public.athlete_profiles') is not null and to_regprocedure('public.is_admin()') is not null) as needs_ok,
       (to_regclass('public.profiles_created_at_id_idx') is not null) as created_at_index,
       (to_regprocedure('public.admin_training_funnel(integer)') is not null) as function_ready;
