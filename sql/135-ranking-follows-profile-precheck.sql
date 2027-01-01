-- Read-only precheck for SQL135, the project you are on.
-- Before: needs_ok true, rank_index true, profile_key true, column_ready false, other_policies 0. The last two
-- counts are for information: rank rows there are, and how many of them will stop being shown to everyone.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.guardian_links') is not null and to_regprocedure('public.player_ranks_follow_hold()') is not null
        and exists (select 1 from pg_attribute where attrelid = 'public.player_ranks'::regclass and attname = 'hidden_by_admin' and not attisdropped)
        and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and policyname = 'player_ranks_select_public')) as needs_ok,
       exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
               where i.indrelid = 'public.player_ranks'::regclass and a.attname = 'player_id') as rank_index,
       exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
               where i.indrelid = 'public.athlete_profiles'::regclass and i.indisunique and i.indnkeyatts = 1 and a.attname = 'user_id') as profile_key,
       exists (select 1 from pg_attribute where attrelid = 'public.player_ranks'::regclass and attname = 'profile_private' and not attisdropped) as column_ready,
       (select count(1) from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
          and policyname not in ('player_ranks_select_public', 'player_ranks_select_signed_in', 'Admin can manage ranks')) as other_policies,
       (select count(1) from public.player_ranks) as rank_rows,
       (select count(1) from public.player_ranks r where r.player_id is not null
          and not exists (select 1 from public.athlete_profiles p where p.user_id = r.player_id and p.is_public)) as rows_to_hide;
