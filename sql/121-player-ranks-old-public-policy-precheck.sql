-- Read-only precheck for SQL121, the project you are on. Run before SQL121, and again after it.
-- Before, on Production: sql120_ready true; policies lists "Admin can manage ranks",
-- "Anyone can view ranks" and player_ranks_select_public; open_to_all 1. On Staging the old policy
-- is not there and open_to_all is 0 already.
-- After: "Anyone can view ranks" gone, open_to_all 0.
-- No backslash or asterisk, so it survives copy and paste from chat.

select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'player_ranks' and column_name = 'hidden_by_admin') as sql120_ready,
       (select json_agg(policyname order by policyname) from pg_policies where schemaname = 'public' and tablename = 'player_ranks') as policies,
       (select count(1) from pg_policies where schemaname = 'public' and tablename = 'player_ranks' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL') and btrim(qual) = 'true') as open_to_all;
