-- 129-training-reminders-schedule.sql
-- After sql/129-training-reminders-v1.sql, and after the pull request with /api/push is live on that project's site.
-- Run as postgres. It turns on Supabase Cron and pg_net, makes the sending key and starts the clock.
-- Safe to run twice: the key is made once, and cron.schedule replaces a job of the same name.
-- FIRST name the site of the project you are on, as its own statement:
--   Staging:     insert into public.push_sender (site_url) values ('https://ballsai-staging.vercel.app') on conflict (id) do update set site_url = excluded.site_url;
--   Production:  insert into public.push_sender (site_url) values ('https://doensai.com') on conflict (id) do update set site_url = excluded.site_url;
-- Without that row nothing is ever sent.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The private key stays in Vault. It goes to our own site only, over HTTPS, and while it waits it is in pg_net's queue, which
-- only a role that can log in to the database reads (no app user can). It can do one thing: knock on phones that said yes.
-- Nobody reads or copies it. To replace it: the down file, then both files again; everyone turns their reminder on again.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'training_push_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'training_push_key', 'Signs training reminders (SQL129)');
  end if;
end;
$$;

-- UTC 0 to 12 = 07:00 to 19:59 in Thailand. This job's own log is kept a week.
select cron.schedule('training-reminders', '* 0-12 * * *', 'select public.send_training_reminders()');
select cron.schedule('training-reminders-log', '30 20 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days' and jobid in (select jobid from cron.job where jobname like 'training-reminders%')$$);
