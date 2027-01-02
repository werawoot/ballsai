-- Rollback of SQL141, as postgres, on the project it was applied to. Nobody can upload a slip afterwards until an upload rule
-- is written again. It does not bring back the rules SQL141 removed, and the reading rule stays.

begin;
set local lock_timeout = '5s';

drop policy if exists "slips_insert_own_team" on storage.objects;
update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'slips';

commit;
