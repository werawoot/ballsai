-- 131-policies-ask-once-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Precheck: sql/131-policies-ask-once-precheck.sql. Postcheck: sql/131-policies-ask-once-postcheck.sql.
-- Rollback: sql/131-policies-ask-once-down.sql.
--
-- Why (owner, 28 Dec 2026, T81): a row level security policy that says auth.uid(), is_admin() or is_organizer() as it is
-- asks again for every row it looks at, and is_admin() reads a table each time. Written (select is_admin()) Postgres asks
-- once per request (https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select).
-- Supabase's own notice (auth_rls_initplan) names 12 on Production, those with auth.uid(); it does not look at is_admin().
-- What: every policy in schema public with such a bare call, 24 on Production and 21 on Staging as read on 28 Dec 2026, is
-- given its own words back with only those calls wrapped. Nothing is typed anew, because the two projects differ. Names,
-- roles, commands and who sees or changes what stay the same: each policy, unwrapped again, must read as it did before,
-- or the whole file is undone. No table, row, function or grant changes. The two policies on storage.objects that ask
-- is_admin() per file (SQL44) are left for later.
-- It holds each table it has changed until the end, some tens of milliseconds in all: run it when few people are on. If a
-- table is busy for a second it gives up, nothing has changed, and it can be run again.
-- Safe to run twice: the second time finds nothing to do.

begin;
set local lock_timeout = '1s';
-- So that Postgres writes the policies out with full names.
set local search_path = '';

do $$
declare
  v_bare constant text := '(?<!SELECT )(?<!SELECT [a-z_.]+\()(auth\.uid|public\.is_admin|public\.is_organizer)\(\)';
  v_wrapped constant text := '\( SELECT (auth\.uid|public\.is_admin|public\.is_organizer)\(\) AS [a-z_]+\)';
  v record;
  v_after record;
  v_count integer := 0;
begin
  if to_regprocedure('auth.uid()') is null or to_regprocedure('public.is_admin()') is null or to_regprocedure('public.is_organizer()') is null then
    raise exception 'SQL131 needs auth.uid(), public.is_admin() and public.is_organizer()';
  end if;
  for v in
    select p.oid, p.polname, c.relname, pg_get_expr(p.polqual, p.polrelid) as uses, pg_get_expr(p.polwithcheck, p.polrelid) as checks
    from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace
    order by c.relname, p.polname
  loop
    continue when concat(v.uses, ' ', v.checks) !~ v_bare;
    execute format('alter policy %I on public.%I', v.polname, v.relname)
      || coalesce(' using (' || regexp_replace(v.uses, v_bare, '(select \1())', 'g') || ')', '')
      || coalesce(' with check (' || regexp_replace(v.checks, v_bare, '(select \1())', 'g') || ')', '');
    select pg_get_expr(p.polqual, p.polrelid) as uses, pg_get_expr(p.polwithcheck, p.polrelid) as checks into v_after from pg_policy p where p.oid = v.oid;
    if regexp_replace(v_after.uses, v_wrapped, '\1()', 'g') is distinct from regexp_replace(v.uses, v_wrapped, '\1()', 'g')
       or regexp_replace(v_after.checks, v_wrapped, '\1()', 'g') is distinct from regexp_replace(v.checks, v_wrapped, '\1()', 'g')
       or concat(v_after.uses, ' ', v_after.checks) ~ v_bare then
      raise exception 'SQL131: policy % on % would not mean the same', v.polname, v.relname;
    end if;
    v_count := v_count + 1;
  end loop;
  raise notice 'SQL131: % policies ask once now', v_count;
end;
$$;

commit;
