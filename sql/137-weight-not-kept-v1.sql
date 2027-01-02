-- 137-weight-not-kept-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs the athlete profile (athlete-profile-v2). Apply AFTER the app that no longer asks is live.
-- Precheck: sql/137-weight-not-kept-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: owner, 1 Jan 2027: the app no longer asks for an athlete's weight, because nothing uses it. What was typed in before
-- is DELETED here and cannot be brought back, and the column takes no new value, from any page or call.
-- The column and athlete_weight_kg (SQL106) stay, so my_profile_home keeps working: both answer null.
-- The private journal of invited adults (SQL124, SQL125) is another table, with its own consent, and is not touched.
-- Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'athlete_profiles' and column_name = 'weight_kg') then
    raise exception 'SQL137 needs athlete_profiles.weight_kg';
  end if;
end;
$$;

update public.athlete_profiles set weight_kg = null where weight_kg is not null;
alter table public.athlete_profiles drop constraint if exists athlete_profiles_weight_not_kept;
alter table public.athlete_profiles add constraint athlete_profiles_weight_not_kept check (weight_kg is null);
comment on column public.athlete_profiles.weight_kg is 'Not kept since SQL137 (owner, 1 Jan 2027): always null.';

commit;
