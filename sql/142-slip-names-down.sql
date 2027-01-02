-- Rollback of SQL142, as postgres, on the project it was applied to. Nobody can upload a slip afterwards until SQL142 is run
-- again, and the bucket's limits on size and kind go. The reading rule stays, and so does the bucket being private.

begin;
set local lock_timeout = '5s';

drop policy if exists "slips_insert_own_team" on storage.objects;
update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'slips';

commit;
