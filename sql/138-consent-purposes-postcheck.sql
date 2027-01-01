-- Read-only postcheck for SQL138, the project you are on.
-- Expected: tables_closed true, triggers 5, app_can_call true, visitor_can_call false, inside_can_call false, old_request_works
-- true, active_version empty, records 0, and heights, efforts and public_profiles as the precheck counted them.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.consent_versions'::regclass, 'public.consent_records'::regclass))
         and not has_table_privilege('anon', 'public.consent_records', 'SELECT')
         and not has_table_privilege('authenticated', 'public.consent_records', 'INSERT')
         and not has_table_privilege('authenticated', 'public.consent_versions', 'SELECT') as tables_closed,
       (select count(1) from pg_trigger t where not t.tgisinternal and t.tgenabled = 'O' and t.tgname in ('consent_versions_kept', 'training_checkins_health_consent',
          'athlete_profiles_purpose_consent', 'athlete_profiles_purpose_recorded', 'guardian_links_consent_end')) as triggers,
       (select bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')) from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname in ('request_guardian_link_with_consents', 'set_consent', 'consent_form')) as app_can_call,
       (select bool_or(has_function_privilege('anon', p.oid, 'EXECUTE')) from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname in ('request_guardian_link_with_consents', 'set_consent', 'consent_form')) as visitor_can_call,
       (select bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE')) from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname in ('start_consent_version', 'consent_settle', 'consent_allows', 'consent_version_now', 'consent_adult')) as inside_can_call,
       has_function_privilege('authenticated', 'public.request_guardian_link(text, boolean)', 'EXECUTE') as old_request_works,
       (select version from public.consent_versions where active) as active_version,
       (select count(1) from public.consent_records) as records,
       (select count(1) from public.athlete_profiles where height_cm is not null) as heights,
       (select count(1) from public.training_checkins where effort is not null) as efforts,
       (select count(1) from public.athlete_profiles where is_public) as public_profiles;
