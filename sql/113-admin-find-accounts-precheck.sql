-- Read-only precheck for SQL113, the project you are on.
-- Expected on both: audit_fn true, organizer_requests true, deletion_requests true, find_fn false,
-- email_idx false, name_idx false, display_idx false.
-- No backslash or asterisk, so it survives copy and paste from chat.

select to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is not null as audit_fn,
       to_regclass('public.organizer_requests') is not null as organizer_requests,
       to_regclass('public.account_deletion_requests') is not null as deletion_requests,
       to_regprocedure('public.admin_find_accounts(text,uuid,integer)') is not null as find_fn,
       to_regclass('public.profiles_email_lower_idx') is not null as email_idx,
       to_regclass('public.profiles_full_name_prefix_idx') is not null as name_idx,
       to_regclass('public.athlete_profiles_display_name_prefix_idx') is not null as display_idx;
