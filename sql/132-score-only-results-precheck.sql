-- Read-only precheck for SQL132, the project you are on.
-- Before, read on 31 Dec 2026: needs_ok true, record_ready false, notice 566772af,
-- void_notice f4c7d056, and
-- recorder 7033ac83 on Production, 58e1369e on Staging. Another fingerprint: stop, the file refuses it too.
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
       (select count(1) from public.player_ranks r where not exists (select 1 from public.player_ratings x where x.player_rank_id = r.id)) as ranks_without_rating;
