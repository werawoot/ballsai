-- Rollback of SQL129, as postgres, on the project it was applied to. Stops the reminders and removes who asked for one;
-- the phones' addresses go with them. Training itself is not touched. The app then offers no reminder. The extensions
-- stay: others may use them.

do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(j.jobname) from cron.job j where j.jobname in ('training-reminders', 'training-reminders-log');
  end if;
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets where name = 'training_push_key';
  end if;
end;
$$;

begin;
drop trigger if exists training_reminders_follow_deletion on public.account_deletion_requests;
drop trigger if exists training_reminders_follow_birth_date on public.athlete_profiles;
drop trigger if exists training_reminders_follow_link on public.guardian_links;
drop table if exists public.training_reminders, public.push_devices, public.push_sender, public.push_requests, public.push_days;
drop function if exists public.send_training_reminders();
drop function if exists public.collect_push_answers();
drop function if exists public.my_reminded_athlete();
drop function if exists public.training_due_today(uuid);
drop function if exists public.training_reminders_follow_birth_date();
drop function if exists public.training_reminders_follow_link();
drop function if exists public.training_reminders_follow_deletion();
drop function if exists public.push_devices_follow_reminders();
drop function if exists public.push_public_key();
drop function if exists public.stop_training_reminder(uuid);
drop function if exists public.save_training_reminder(uuid, time, text);
drop function if exists public.my_training_reminder(uuid);
drop function if exists public.training_reminder_role(uuid);
commit;
