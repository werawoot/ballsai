select not exists (select from public.measurement_access) as closed,
  exists (select from pg_constraint where conrelid='public.training_measurements'::regclass
    and conname='journal_not_empty' and convalidated) as requires_value,
  exists (select from pg_constraint where conrelid='public.measurement_consent'::regclass
    and pg_get_constraintdef(oid) like '%v2%') as consent_v2,
  (select count(*) = 3 from pg_policies where schemaname='public'
    and policyname in ('read_own_access','own_consent','own_adult_journal') and qual like '%>= 20%') as age_gate,
  not has_function_privilege('authenticated','public.purge_expired_measurements()', 'EXECUTE')
    and not has_function_privilege('anon','public.purge_expired_measurements()', 'EXECUTE') as restricted,
  exists (select from cron.job where jobname='journal-expiry-v2' and active
    and schedule='5 17 * * *' and command='select public.purge_expired_measurements()') as scheduled;
