-- 142-slip-names-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate owner approval, and only after the
-- app that names a slip by its kind is out. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL12 (production-hardening) and SQL104, and comes after SQL139. It carries all of SQL141, so a new database runs this one and not 141.
-- No file and no row changes. Precheck: sql/142-slip-names-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: what SQL141 set up, with the whole name of a slip counting:
--   * the organizer's rule compares the whole name, which the index on payments.slip_url answers;
--   * a slip's name is the payer, the team, the time and the kind, as the payment page writes it, and nothing else;
--   * the rules of sql/supabase-rls.sql on the bucket (runbook step 3) go too, so a new database ends the same.
-- It stops, changing nothing, when it finds a rule on the bucket it does not know, or one that names no bucket
-- (SQL139 has two, which are known). Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'slips') then
    raise exception 'SQL142 needs the slips bucket';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and concat(qual, with_check) like '%''slips''%'
      and policyname not in ('Anyone can view slips', 'Anyone can upload slips', 'slips_public_read', 'slips_owner_insert', 'slips_owner_delete', 'slips_read_owner_organizer_admin', 'slips_insert_own_team')) then
    raise exception 'SQL142 found a rule on the slips bucket it does not know';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and concat(qual, with_check) not like '%bucket_id = ''%' and policyname not in ('retention_due_read', 'retention_due_delete')) then
    raise exception 'SQL142 found a rule that reaches every bucket';
  end if;
end $$;

drop policy if exists "Anyone can view slips" on storage.objects;
drop policy if exists "Anyone can upload slips" on storage.objects;
drop policy if exists "slips_public_read" on storage.objects;
drop policy if exists "slips_owner_insert" on storage.objects;
drop policy if exists "slips_owner_delete" on storage.objects;

drop policy if exists "slips_read_owner_organizer_admin" on storage.objects;
create policy "slips_read_owner_organizer_admin" on storage.objects
for select to authenticated
using (
  bucket_id = 'slips'
  and (
    split_part(name, '_', 1) = (select auth.uid())::text
    or (select public.is_admin())
    or exists (
      select 1
      from public.payments p
      join public.tournaments tr on tr.id = p.tournament_id
      where p.slip_url = storage.objects.name
        and tr.organizer_id = (select auth.uid())
    )
  )
);

drop policy if exists "slips_insert_own_team" on storage.objects;
create policy "slips_insert_own_team" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'slips'
  and name ~ '^[0-9a-f-]{36}_[0-9a-f-]{36}_[0-9]{13}[.](jpg|png|webp)$'
  and split_part(name, '_', 1) = (select auth.uid())::text
  and exists (
    select 1
    from public.teams t
    where t.created_by = (select auth.uid())
      and t.status = 'pending'
      and t.id::text = split_part(storage.objects.name, '_', 2)
  )
);

update storage.buckets
set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'slips';

commit;
