-- Read-only postcheck for SQL139, the project you are on.
-- Expected: functions 8, definers true, app_can_call false, storage_question true, tables_closed 5, policies 2, scheduled false (true only
-- after sql/139-data-retention-schedule.sql), fingerprint 31bbd0f3, and the preview: what the first run would find.
-- No backslash or asterisk, so it survives copy and paste from chat.

with f as (
  select p.oid, p.proname, p.prosrc, p.prosecdef and p.proconfig = array['search_path=""'] as safe
  from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'retention%' or p.proname = 'run_data_retention')
)
select (select count(1) from f) as functions,
       (select bool_and(safe) from f) as definers,
       (select bool_or(has_function_privilege('authenticated', oid, 'EXECUTE') or (proname <> 'retention_file_due' and has_function_privilege('anon', oid, 'EXECUTE'))) from f) as app_can_call,
       has_function_privilege('anon', 'public.retention_file_due(text,text)', 'EXECUTE') as storage_question,
       (select count(1) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and c.relname like 'retention%' and (c.relrowsecurity or c.relkind = 'v')
          and not has_table_privilege('anon', c.oid, 'SELECT') and not has_table_privilege('authenticated', c.oid, 'SELECT')) as tables_closed,
       (select count(1) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('retention_due_read', 'retention_due_delete') and roles = array['anon']::name[]) as policies,
       case when to_regclass('cron.job') is null then false
            else (xpath('/row/n/text()', query_to_xml('select count(1) as n from cron.job where jobname = ''data-retention''', false, true, '')))[1]::text <> '0' end as scheduled,
       (select left(md5(string_agg(prosrc, '' order by proname)), 8) from f) as fingerprint,
       public.retention_preview() as preview;
