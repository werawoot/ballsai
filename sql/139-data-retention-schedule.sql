-- 139-data-retention-schedule.sql
-- THIS STARTS THE DELETING. After sql/139-data-retention-v1.sql, with the owner's own approval for this
-- file ("อนุมัติเริ่มลบข้อมูล" and the project), not the one for the v1 file. Run as postgres.
-- On Production only when backups are on (sql/139 cannot bring anything back).
-- First read what it would do: select public.retention_preview();
-- Then say where this project's files are, as its own statement. The key is the PUBLIC one (publishable, or the old anon key) of
-- Settings > API Keys, the same as NEXT_PUBLIC_SUPABASE_ANON_KEY. NEVER a secret or service_role key.
--   insert into public.retention_storage (api_url, public_key) values ('https://PROJECT_REF.supabase.co', 'PUBLIC KEY')
--   on conflict (id) do update set api_url = excluded.api_url, public_key = excluded.public_key;
-- Without that row every run stops before it deletes anything.
-- Safe to run twice: cron.schedule replaces a job of the same name. To stop: select cron.unschedule('data-retention');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (select 1 from public.retention_storage) then raise exception 'SQL139: say where the files are first (public.retention_storage)'; end if;
  if exists (select 1 from public.payments where slip_url like 'http%') then raise exception 'SQL139: a slip kept as a whole address would look like nobody''s file; fix it first'; end if;
  if to_regprocedure('net.http_delete(text,jsonb,jsonb,integer,jsonb)') is null then raise exception 'SQL139: this pg_net cannot send a list of files'; end if;
end;
$$;

-- UTC 19:00 to 21:50 = 02:00 to 04:50 in Thailand, every ten minutes: what one run leaves, the next takes.
select cron.schedule('data-retention', '*/10 19-21 * * *', 'select public.run_data_retention()');
select cron.schedule('data-retention-log', '40 20 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '30 days' and jobid in (select jobid from cron.job where jobname like 'data-retention%')$$);
