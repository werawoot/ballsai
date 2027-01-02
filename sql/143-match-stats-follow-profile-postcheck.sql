-- Read-only postcheck for SQL143, the project you are on.
-- Expected: open_rules 0, no_row_security 0; rules 6 on Staging and 7 on Production; fingerprint e8e37da6 on both;
-- staff_function true, visitor_calls false; row counts as in the precheck.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from pg_policies where schemaname = 'public' and qual = 'true' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as open_rules,
       (select count(1) from pg_class where relnamespace = 'public'::regnamespace and not relrowsecurity
          and relname in ('player_ranks', 'athlete_profiles', 'player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as no_row_security,
       (select count(1) from pg_policies where schemaname = 'public' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as rules,
       (select left(md5(string_agg(policyname || cmd || roles::text || regexp_replace(qual, '[[:space:]]+', '', 'g'), '|' order by policyname)), 8)
          from pg_policies where schemaname = 'public' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance')) as fingerprint,
       has_function_privilege('authenticated', 'public.team_match_athletes(uuid)', 'execute') as staff_function,
       has_function_privilege('anon', 'public.team_match_athletes(uuid)', 'execute') as visitor_calls,
       (select count(1) from public.player_ratings) as ratings,
       (select count(1) from public.rating_events) as events,
       (select count(1) from public.match_player_performances) as performances,
       (select count(1) from public.data_provenance) as records;
