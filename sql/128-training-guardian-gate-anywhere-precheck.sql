-- Read-only precheck for SQL128, the project you are on.
-- Before: needs_ok true, links_index true. gate_ready is false on Production before the first run; true
-- where SQL127 or SQL128 ran. self_tests_table is true on Staging, false on Production until SQL96. The two counts are how many people are
-- asked something new: running programmes without a birth date go on (only a new start asks), and
-- under-11s without a guardian cannot save until one confirms.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.guardian_links') is not null and to_regclass('public.training_checkins') is not null
        and to_regclass('public.athlete_training_goals') is not null
        and to_regclass('public.run_logs') is not null and to_regclass('public.run_goals') is not null
        and to_regprocedure('public.training_today()') is not null) as needs_ok,
       exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
               where i.indrelid = to_regclass('public.guardian_links') and a.attname = 'athlete_id') as links_index,
       (to_regprocedure('public.training_guardian_gate()') is not null) as gate_ready,
       (to_regclass('public.athlete_self_tests') is not null) as self_tests_table,
       (select count(1) from public.athlete_profiles where birth_date is null) as athletes_without_birth_date,
       (select count(1) from public.athlete_profiles p where p.birth_date > (current_date - interval '11 years')::date
          and not exists (select 1 from public.guardian_links g where g.athlete_id = p.user_id and g.status = 'accepted' and g.consent_at is not null)) as under_11_without_guardian;
