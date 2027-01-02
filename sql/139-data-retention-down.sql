-- Rollback of SQL139, as postgres, on the project it was applied to. The deleting stops at once.
-- What was deleted does NOT come back. The 30 days of every waiting child start again if SQL139 is applied again.
-- It stops when files still wait for their deletion: a child's data is already erased and only this list knows their photos. Let the
-- runs finish first (select public.retention_preview(); files_left 0 and accounts_left 0).

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.retention_files') is not null then
    if exists (select 1 from public.retention_files) then raise exception 'SQL139 down: files still wait to be deleted'; end if;
    if exists (select 1 from public.retention_waits where erased_at is not null) then raise exception 'SQL139 down: accounts still wait to be removed'; end if;
  end if;
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('data-retention', 'data-retention-log');
  end if;
end;
$$;

drop policy if exists retention_due_read on storage.objects;
drop policy if exists retention_due_delete on storage.objects;
drop function if exists public.run_data_retention(), public.retention_erase_child(uuid), public.retention_list_photos(uuid), public.retention_mark_children(), public.retention_tell(uuid, date, boolean), public.retention_preview(),
  public.retention_file_due(text, text), public.retention_keeps(uuid), public.retention_slips_due();
drop view if exists public.retention_children;
drop table if exists public.retention_days, public.retention_waits, public.retention_files, public.retention_storage;
drop index if exists public.athlete_profiles_birth_date_idx;

commit;
