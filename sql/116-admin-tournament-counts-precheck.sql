-- Read-only precheck for SQL116, the project you are on.
-- Expected on both: teams true, payments true, rejected_at true, counts_fn false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regclass('public.teams') is not null as teams,
       to_regclass('public.payments') is not null as payments,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payments' and column_name = 'rejected_at') as rejected_at,
       to_regprocedure('public.admin_tournament_counts(uuid[])') is not null as counts_fn;
