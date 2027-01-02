-- Read-only precheck for SQL143, the project you are on.
-- Before: needs_ok true, other_rules 0, no_row_security 0. Write the row counts down: applying changes no row.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.data_provenance') is not null and to_regprocedure('public.is_team_staff(uuid)') is not null
        and to_regprocedure('public.can_view_verification_event_subject(text, uuid)') is not null
        and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_signed_in')) as needs_ok,
       (select count(1) from pg_policies where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
          and tablename in ('player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')
          and policyname not in ('player_ratings_select_public', 'rating_events_select_public',
            'match_player_performances_select_public', 'match_player_performances_select_signed_in', 'data_provenance_public_accepted',
            'data_provenance_subject_or_admin', 'Anyone can read player_rank_history', 'player_rank_history_select_public')) as other_rules,
       (select count(1) from pg_class where relnamespace = 'public'::regnamespace and not relrowsecurity
          and relname in ('player_ranks', 'athlete_profiles', 'player_ratings', 'rating_events', 'match_player_performances', 'data_provenance', 'player_rank_history')) as no_row_security,
       (select count(1) from public.player_ratings) as ratings,
       (select count(1) from public.rating_events) as events,
       (select count(1) from public.match_player_performances) as performances,
       (select count(1) from public.data_provenance) as records;
