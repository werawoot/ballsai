-- Read-only precheck for SQL121, the project you are on. Run before SQL121, and again after it.
-- Before, on Production: sql120_ready true; policies lists "Admin can manage ranks",
-- "Anyone can view ranks" and player_ranks_select_public; open_to_all 1. On Staging the old policy
-- is not there and open_to_all is 0 already.
-- After: "Anyone can view ranks" gone, open_to_all 0, follow_trigger 1. "Admin can manage ranks" reads
-- only for admins (its qual checks profiles.role = 'admin').
-- No backslash or asterisk, so it survives copy and paste from chat.

select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'player_ranks' and column_name = 'hidden_by_admin') as sql120_ready,
       (select json_agg(json_build_object('name', policyname, 'cmd', cmd, 'roles', roles, 'qual', qual) order by policyname) from pg_policies where schemaname = 'public' and tablename = 'player_ranks') as policies,
       (select count(1) from pg_trigger where tgrelid = 'public.player_ranks'::regclass and tgname = 'player_ranks_follow_hold') as follow_trigger,
       (select count(1) from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL') and btrim(qual) = 'true') as open_to_all;
