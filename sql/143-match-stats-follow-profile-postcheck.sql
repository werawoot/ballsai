-- Read-only postcheck for SQL143, the project you are on.
-- Expected: open_rules 0; rules 7 on Staging and 8 on Production; the same fingerprint on both; row counts as in the precheck.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from pg_policies where schemaname = 'public' and qual = 'true' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as open_rules,
       (select count(1) from pg_policies where schemaname = 'public' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as rules,
       (select left(md5(string_agg(policyname || cmd || roles::text || regexp_replace(qual, '[[:space:]]+', '', 'g'), '|' order by policyname)), 8)
          from pg_policies where schemaname = 'public' and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance')) as fingerprint,
       (select count(1) from public.player_ratings) as ratings,
       (select count(1) from public.rating_events) as events,
       (select count(1) from public.match_player_performances) as performances,
       (select count(1) from public.data_provenance) as records;
