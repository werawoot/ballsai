-- Stop unless every result is true. Confirm project and approval separately.
select to_regclass('public.measurement_access') is null as fresh_access,
       to_regclass('public.training_measurements') is null as fresh_journal,
       to_regclass('public.measurement_consent') is null as fresh_consent,
       to_regprocedure('public.public_athlete_age(uuid)') is not null as age_ready,
       pg_get_functiondef(to_regprocedure('public.delete_my_athlete_data()'))
         ilike '%delete from public.athlete_profiles%' as profile_erased;
