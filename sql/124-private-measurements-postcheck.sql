-- Expect three rows with RLS, a cascade and no anonymous access, then true.
select c.relname, c.relrowsecurity, con.confdeltype = 'c' as cascades,
       con.confrelid::regclass as parent, not has_table_privilege('anon', c.oid, 'select') as private
from pg_class c join pg_constraint con on con.conrelid = c.oid and con.contype = 'f'
where c.oid in ('public.measurement_access'::regclass, 'public.measurement_consent'::regclass, 'public.training_measurements'::regclass);
select exists (select from pg_trigger where tgrelid = 'public.athlete_profiles'::regclass
               and tgname = 'clear_ineligible_journal' and tgenabled = 'O') as cleanup_enabled;
select not exists (select 1 from public.measurement_access) as pilot_closed,
       not has_table_privilege('authenticated','public.measurement_access','INSERT, UPDATE, DELETE') as access_protected;
