-- Read-only postcheck for SQL141, the project you are on.
-- Expected: rules slips_insert_own_team INSERT, slips_read_owner_organizer_admin SELECT; signed_in_only true; private true;
-- size_limit 5242880; kinds 3; files as in the precheck.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select string_agg(policyname || ' ' || cmd, ', ' order by policyname) from pg_policies
          where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) like '%''slips''%') as rules,
       (select bool_and(roles = array['authenticated']::name[]) from pg_policies
          where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) like '%''slips''%') as signed_in_only,
       not b.public as private, b.file_size_limit as size_limit, cardinality(b.allowed_mime_types) as kinds,
       (select count(1) from storage.objects where bucket_id = 'slips') as files
from storage.buckets b where b.id = 'slips';
