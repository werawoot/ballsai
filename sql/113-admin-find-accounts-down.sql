-- Rollback of SQL113, either project, as postgres. Removes admin_find_accounts and its three
-- indexes. Search audit entries already written stay (the log is append-only).

begin;

drop function if exists public.admin_find_accounts(text, uuid, integer);
drop index if exists public.profiles_email_lower_idx;
drop index if exists public.profiles_full_name_prefix_idx;
drop index if exists public.athlete_profiles_display_name_prefix_idx;

commit;
