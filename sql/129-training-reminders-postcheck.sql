-- Read-only postcheck for SQL129, the project you are on. One row a check, every ok true after the main file.
-- No backslash or asterisk, so it survives copy and paste from chat.

with f as (
  select p.proname as name, p.oid, p.prosecdef as definer, p.proconfig = array['search_path=""'] as empty_path
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('training_reminder_role', 'my_training_reminder', 'save_training_reminder', 'stop_training_reminder',
    'push_public_key', 'push_devices_follow_reminders', 'training_reminders_follow_deletion', 'training_reminders_follow_birth_date', 'training_reminders_follow_link', 'my_reminded_athlete', 'training_due_today', 'collect_push_answers', 'send_training_reminders')
), t as (
  select c.oid, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('training_reminders', 'push_devices', 'push_sender', 'push_requests', 'push_days')
)
select 'thirteen_functions_definer_empty_path' as check_name, count(1) = 13 and bool_and(definer and empty_path) as ok from f
union all
select 'users_call_only_theirs', bool_and(has_function_privilege('authenticated', oid, 'EXECUTE')
  = (name in ('my_training_reminder', 'save_training_reminder', 'stop_training_reminder', 'my_reminded_athlete', 'push_public_key'))) from f
union all
select 'signed_out_read_only_the_public_key', bool_and(has_function_privilege('anon', oid, 'EXECUTE') = (name = 'push_public_key')) from f
union all
select 'five_tables_closed', count(1) = 5 and bool_and(relrowsecurity
  and not has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE') and not has_table_privilege('authenticated', oid, 'SELECT, INSERT, UPDATE, DELETE')) from t;

-- The functions as applied, to compare with the sandbox's (docs/closed-beta-runbook.md, row 129).
select left(md5(string_agg(p.proname || p.prosrc, '' order by p.proname)), 8) as fingerprint
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('training_reminder_role', 'my_training_reminder', 'save_training_reminder', 'stop_training_reminder',
  'push_public_key', 'push_devices_follow_reminders', 'training_reminders_follow_deletion', 'training_reminders_follow_birth_date',
  'training_reminders_follow_link', 'my_reminded_athlete', 'training_due_today', 'collect_push_answers', 'send_training_reminders');

-- After the schedule file as well: scheduled 1, key 1. A minute or two later, between 07:00 and 20:00, ready true.
-- Run it on its own once pg_cron is on:
--   select (select count(1) from cron.job where jobname = 'training-reminders' and active) as scheduled,
--          (select count(1) from vault.secrets where name = 'training_push_key') as key,
--          (select public_key is not null from public.push_sender) as ready;
