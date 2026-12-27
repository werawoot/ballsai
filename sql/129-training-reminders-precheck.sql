-- Read-only precheck for SQL129, the project you are on.
-- Before: needs_ok true, vault_ok true, cron_available true, net_available true, function_ready false.
-- programmes_over_8_weeks is not in the database: the content file is checked by the tests.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.guardian_links') is not null and to_regclass('public.training_checkins') is not null
        and to_regprocedure('public.training_today()') is not null and to_regclass('public.account_deletion_requests') is not null) as needs_ok,
       (to_regclass('vault.decrypted_secrets') is not null) as vault_ok,
       exists (select 1 from pg_available_extensions where name = 'pg_cron') as cron_available,
       exists (select 1 from pg_available_extensions where name = 'pg_net') as net_available,
       (to_regprocedure('public.send_training_reminders()') is not null) as function_ready;
