-- Read-only postcheck for SQL133, the project you are on.
-- Expected on both projects: needs_ok true, keep_team 868e0704, save_team c6d0f5d7, remove_team 3cbf1506, coach_may_be_empty true,
-- columns_a_person_may_change status, anyone_can_call false, signed_in_can_call true; teams as before.
-- No backslash or asterisk, so it survives copy and paste from chat.
select (to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)') is not null
        and exists (select 1 from pg_constraint where conrelid = 'public.teams'::regclass and conname = 'teams_kind_check')) as needs_ok,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.keep_as_my_team(uuid)')) as keep_team,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.save_added_team(uuid,uuid,text)')) as save_team,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.remove_added_team(uuid)')) as remove_team,
       (select is_nullable = 'YES' from information_schema.columns where table_schema = 'public' and table_name = 'teams' and column_name = 'created_by') as coach_may_be_empty,
       (select string_agg(a.attname, ',' order by a.attnum) from pg_attribute a where a.attrelid = 'public.teams'::regclass and a.attnum > 0 and not a.attisdropped
          and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')) as columns_a_person_may_change,
       (select count(1) from public.teams) as teams,
       (select count(1) from public.teams where created_by is null) as teams_without_coach,
       (has_function_privilege('anon', to_regprocedure('public.save_added_team(uuid,uuid,text)'), 'EXECUTE')
        or has_function_privilege('anon', to_regprocedure('public.remove_added_team(uuid)'), 'EXECUTE')) as anyone_can_call,
       (has_function_privilege('authenticated', to_regprocedure('public.save_added_team(uuid,uuid,text)'), 'EXECUTE')
        and has_function_privilege('authenticated', to_regprocedure('public.remove_added_team(uuid)'), 'EXECUTE')) as signed_in_can_call;
