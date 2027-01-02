-- Read-only precheck for SQL142, the project you are on.
-- Before: bucket true, rules_known true, rules_of_no_bucket 2 (the two of SQL139; another number means a rule that reaches every
-- bucket: look at it first). Write files down: applying changes no file.
-- No backslash or asterisk, so it survives copy and paste from chat.

select exists (select 1 from storage.buckets where id = 'slips') as bucket,
       not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) like '%''slips''%'
         and policyname not in ('Anyone can view slips', 'Anyone can upload slips', 'slips_public_read', 'slips_owner_insert', 'slips_owner_delete', 'slips_read_owner_organizer_admin', 'slips_insert_own_team')) as rules_known,
       (select count(1) from pg_policies where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) not like '%bucket_id = ''%') as rules_of_no_bucket,
       (select count(1) from storage.objects where bucket_id = 'slips') as files;
