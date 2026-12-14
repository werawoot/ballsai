-- Read-only precheck for SQL123, the project you are on. Run before SQL123, and again after it.
-- Before: needs_ok true, seconds_ready false, effort_ready false; checkins is the row count.
-- After: seconds_ready true, effort_ready true, checkins unchanged.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.training_checkins') is not null) as needs_ok,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'seconds_trained') as seconds_ready,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort') as effort_ready,
       (select count(1) from public.training_checkins) as checkins;
