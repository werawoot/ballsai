-- Read-only precheck for SQL117, the project you are on.
-- Expected on both: counts_fp a3457913 (SQL116), stuck_fn false, the three indexes false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_tournament_counts(uuid[])')) as counts_fp,
       to_regprocedure('public.admin_stuck_teams(text,timestamptz,uuid,integer)') is not null as stuck_fn,
       to_regclass('public.teams_pending_since_idx') is not null as teams_idx,
       to_regclass('public.payments_pending_since_idx') is not null as pending_idx,
       to_regclass('public.payments_rejected_team_idx') is not null as rejected_idx;
