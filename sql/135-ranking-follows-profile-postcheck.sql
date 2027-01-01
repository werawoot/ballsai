-- Read-only postcheck for SQL135, the project you are on.
-- Expected: triggers 2, definers 2, anyone_can_call false, visitor_policy true, signed_in_policy true,
-- other_policies 0, rows_out_of_step 0, writable false, fingerprints athlete_profiles_mark_ranks dd7ea9ab, player_ranks_follow_profile d438d749.
-- writable: a signed-in account has no right to, and no policy lets anyone but an admin. (Supabase grants a visitor the
-- right on every table; with no policy it changes no row.)
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from pg_trigger t where t.tgname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks') and t.tgenabled = 'O') as triggers,
       (select count(1) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks')
          and p.prosecdef and p.proconfig = array['search_path=""']) as definers,
       (select bool_or(has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks')) as anyone_can_call,
       (select roles = array['anon']::name[] and qual like '%profile_private%' from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_public') as visitor_policy,
       (select roles = array['authenticated']::name[] and qual like '%profile_private%' and qual like '%guardian_links%' from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_signed_in') as signed_in_policy,
       (select count(1) from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
          and policyname not in ('player_ranks_select_public', 'player_ranks_select_signed_in', 'Admin can manage ranks')) as other_policies,
       (select count(1) from public.player_ranks r where r.player_id is not null and r.profile_private
          = exists (select 1 from public.athlete_profiles p where p.user_id = r.player_id and p.is_public)) as rows_out_of_step,
       (has_column_privilege('authenticated', 'public.player_ranks', 'profile_private', 'UPDATE') or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks'
          and permissive = 'PERMISSIVE' and cmd in ('UPDATE', 'ALL') and policyname <> 'Admin can manage ranks')) as writable,
       (select string_agg(p.proname || ' ' || left(md5(p.prosrc), 8), ', ' order by p.proname) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks')) as fingerprints;
