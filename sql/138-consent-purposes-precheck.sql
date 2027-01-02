-- Read-only precheck for SQL138, the project you are on.
-- Before: needs_ok true, already_there false, fingerprints request_guardian_link 9590e0bd, revoke_guardian_link fe795063
-- (SQL136). The counts are for information: what a later start_consent_version would look at.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regprocedure('public.training_today()') is not null
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort')
        and exists (select 1 from pg_trigger where tgname = 'athlete_profiles_guardian_consent_guard' and tgrelid = 'public.athlete_profiles'::regclass and tgenabled = 'O')) as needs_ok,
       to_regclass('public.consent_records') is not null as already_there,
       (select string_agg(p.proname || ' ' || left(md5(p.prosrc), 8), ', ' order by p.proname) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')) as fingerprints,
       (select count(1) from public.athlete_profiles where height_cm is not null) as heights,
       (select count(1) from public.training_checkins where effort is not null) as efforts,
       (select count(1) from public.athlete_profiles where is_public) as public_profiles,
       (select count(1) from public.guardian_links where status = 'accepted') as accepted_links;
