-- Read-only precheck for SQL136, the project you are on.
-- Before: needs_ok true, email_index true, other_instances 0, minors_without_consent 0, already_there false, fingerprints
-- request_guardian_link bf71d3b3, revoke_guardian_link 89eeaada (SQL21). The last two counts are for information.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.guardian_links') is not null and to_regprocedure('public.request_guardian_link(text, boolean)') is not null
        and to_regprocedure('public.revoke_guardian_link(uuid)') is not null
        and exists (select 1 from pg_trigger where tgname = 'athlete_profiles_guardian_consent_guard' and tgrelid = 'public.athlete_profiles'::regclass and tgenabled = 'O')) as needs_ok,
       exists (select 1 from pg_indexes where schemaname = 'auth' and tablename = 'users' and indexname = 'users_instance_id_email_idx') as email_index,
       (select count(1) from auth.users u where u.instance_id is distinct from '00000000-0000-0000-0000-000000000000') as other_instances,
       (select count(1) from public.athlete_profiles p where p.is_public and p.birth_date > current_date - interval '20 years'
          and not exists (select 1 from public.guardian_links g where g.athlete_id = p.user_id and g.status = 'accepted' and g.consent_at is not null)) as minors_without_consent,
       exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'request_guardian_link' and p.prosrc like '%GUARDIAN_ALREADY_LINKED%') as already_there,
       (select string_agg(p.proname || ' ' || left(md5(p.prosrc), 8), ', ' order by p.proname) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('request_guardian_link', 'revoke_guardian_link')) as fingerprints,
       (select count(1) from public.guardian_links where status = 'accepted') as accepted_links,
       (select count(1) from public.guardian_links where status = 'pending') as waiting_requests;
