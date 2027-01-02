-- Read-only precheck for SQL141, the project you are on.
-- Before: bucket true, private true, rules_known true. Write rules and files down: applying changes no file.
-- No backslash or asterisk, so it survives copy and paste from chat.

select exists (select 1 from storage.buckets where id = 'slips') as bucket,
       (select not public from storage.buckets where id = 'slips') as private,
       not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) like '%''slips''%'
         and policyname not in ('Anyone can view slips', 'Anyone can upload slips', 'slips_public_read', 'slips_read_owner_organizer_admin', 'slips_insert_own_team')) as rules_known,
       (select count(1) from pg_policies where schemaname = 'storage' and tablename = 'objects' and concat(qual, with_check) like '%''slips''%') as rules,
       (select count(1) from storage.objects where bucket_id = 'slips') as files;
