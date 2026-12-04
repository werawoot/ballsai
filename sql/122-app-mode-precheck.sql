-- Read-only precheck for SQL122, the project you are on. Run before SQL122, and again after it.
-- Before: needs_ok true, column_ready false, function_ready false; would_compete is how many
-- accounts the backfill moves to compete mode (accepted team member or a rank row), out of profiles.
-- After: column_ready true, function_ready true, compete equals would_compete from before (plus any
-- athlete who switched since).
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.team_members') is not null and to_regclass('public.player_ranks') is not null) as needs_ok,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'app_mode') as column_ready,
       (to_regprocedure('public.set_my_app_mode(text)') is not null) as function_ready,
       (select count(1) from public.profiles) as profiles,
       (select count(1) from public.profiles p
         where exists (select 1 from public.team_members tm where tm.athlete_id = p.id and tm.status = 'accepted')
            or exists (select 1 from public.player_ranks r where r.player_id = p.id)) as would_compete;
