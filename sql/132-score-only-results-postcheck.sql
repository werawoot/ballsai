-- Read-only postcheck for SQL132, the project you are on: the precheck's question, and the new function.
-- Expected on both projects: needs_ok true, record_ready true, recorder 8422eee8, notice 8c02220a, void_notice cf0b4916, write_rules 0,
-- writable 0, new_function 48d1ec77, anyone_can_call false, signed_in_can_call true,
-- old_ways_open 0; results as before.
-- No backslash or asterisk, so it survives copy and paste from chat.
select (to_regprocedure('public.record_match_result_once(uuid,uuid,uuid,uuid,integer,integer,jsonb)') is not null
        and to_regprocedure('public.record_match_result_first_rank(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text)') is not null
        and to_regprocedure('public.void_match_result_safely(uuid)') is not null
        and to_regclass('public.match_results_tournament_created_idx') is not null
        and exists (select 1 from pg_trigger where tgname = 'match_performance_roster_guard' and tgenabled = 'O')) as needs_ok,
       (to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)') is not null) as record_ready,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.record_match_result_safely(uuid,uuid,uuid,integer,integer,jsonb)')) as recorder,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.notify_match_result_created()')) as notice,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.notify_match_result_voided()')) as void_notice,
       (select count(1) from pg_policies where schemaname = 'public' and cmd = 'ALL'
          and tablename in ('match_results', 'match_player_performances', 'player_ratings', 'rating_events')) as write_rules,
       (select count(1) from unnest(array['match_results', 'match_player_performances', 'player_ratings', 'rating_events']) t
          where has_table_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE, DELETE')) as writable,
       (select count(1) from public.match_results) as results,
       (select count(1) from public.player_ranks r where not exists (select 1 from public.player_ratings x where x.player_rank_id = r.id)) as ranks_without_rating,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)')) as new_function,
       has_function_privilege('anon', to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)'), 'EXECUTE') as anyone_can_call,
       has_function_privilege('authenticated', to_regprocedure('public.record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid)'), 'EXECUTE') as signed_in_can_call,
       (select count(1) from pg_proc where pronamespace = 'public'::regnamespace
          and proname in ('record_match_result_safely', 'record_match_result_once', 'record_match_result_first_rank')
          and has_function_privilege('authenticated', oid, 'EXECUTE')) as old_ways_open;
