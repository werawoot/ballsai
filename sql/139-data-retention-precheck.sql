-- Read-only precheck for SQL139, the project you are on.
-- Expected: needs_ok true, storage_ok true, slip_index true, cron_available and net_available true, already_there false. The counts
-- are what is there today; full_url_slips should be 0 (an old slip kept as a whole address is not matched to its payment, and
-- the schedule file refuses to start).
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.guardian_links') is not null and to_regclass('public.coach_athlete_notes') is not null and to_regclass('public.account_deletion_requests') is not null
          and to_regprocedure('public.training_today()') is not null and to_regprocedure('public.delete_my_athlete_data()') is not null
          and exists (select 1 from pg_constraint where conname = 'notifications_notification_type_check' and pg_get_constraintdef(oid) like '%account_notice%')) as needs_ok,
       to_regprocedure('storage.allow_any_operation(text[])') is not null as storage_ok,
       to_regclass('public.payments_slip_url_idx') is not null as slip_index,
       exists (select 1 from pg_available_extensions where name = 'pg_cron') as cron_available,
       exists (select 1 from pg_available_extensions where name = 'pg_net') as net_available,
       to_regprocedure('public.run_data_retention()') is not null as already_there,
       (select count(1) from public.coach_athlete_notes where expires_at <= now()) as notes_due,
       (select count(1) from storage.objects where bucket_id = 'slips') as slip_files,
       (select count(1) from public.payments where slip_url like 'http%') as full_url_slips,
       (select count(1) from public.athlete_profiles p where p.birth_date > (public.training_today() - interval '11 years')::date) as under_11;
