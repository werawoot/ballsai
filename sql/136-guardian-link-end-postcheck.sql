-- Read-only postcheck for SQL136, the project you are on.
-- Expected: definers 2, signed_in_can_call true, visitor_can_call false, minors_without_consent 0, fingerprints
-- request_guardian_link 9590e0bd, revoke_guardian_link fe795063.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select count(1) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')
          and p.prosecdef and p.proconfig = array['search_path=""']) as definers,
       (select bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')) as signed_in_can_call,
       (select bool_or(has_function_privilege('anon', p.oid, 'EXECUTE')) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')) as visitor_can_call,
       (select count(1) from public.athlete_profiles p where p.is_public and p.birth_date > current_date - interval '20 years'
          and not exists (select 1 from public.guardian_links g where g.athlete_id = p.user_id and g.status = 'accepted' and g.consent_at is not null)) as minors_without_consent,
       (select string_agg(p.proname || ' ' || left(md5(p.prosrc), 8), ', ' order by p.proname) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')) as fingerprints;
