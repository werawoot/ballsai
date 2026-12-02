-- Read-only postcheck for SQL117, the project you are on.
-- Expected on both: stuck_definer true, stuck_callable_signed_out false, stuck_callable_users true,
-- the three indexes true, stuck_fp and counts_fp the same on Staging and Production.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.admin_stuck_teams(text,timestamptz,uuid,integer)')) as stuck_definer,
       has_function_privilege('anon', 'public.admin_stuck_teams(text,timestamptz,uuid,integer)', 'EXECUTE') as stuck_callable_signed_out,
       has_function_privilege('authenticated', 'public.admin_stuck_teams(text,timestamptz,uuid,integer)', 'EXECUTE') as stuck_callable_users,
       to_regclass('public.teams_pending_since_idx') is not null as teams_idx,
       to_regclass('public.payments_pending_since_idx') is not null as pending_idx,
       to_regclass('public.payments_rejected_team_idx') is not null as rejected_idx,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_stuck_teams(text,timestamptz,uuid,integer)')) as stuck_fp,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.admin_tournament_counts(uuid[])')) as counts_fp;
