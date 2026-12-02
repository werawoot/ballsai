-- 116-admin-tournament-counts-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs sql/101 (teams, payments) and SQL105 (rejected payments).
-- Precheck: sql/116-admin-tournament-counts-precheck.sql.
-- Postcheck: sql/116-admin-tournament-counts-postcheck.sql.
-- Rollback: sql/116-admin-tournament-counts-down.sql.
--
-- Why (owner, 2 Dec 2026, part 3 of the admin pages: "ภาพรวมทัวร์นาเมนต์และสลิป"): /admin/tournaments
-- lists every tournament a page at a time, each with its teams and slips counted. Counting with one
-- request per tournament grows with the page; this counts a whole page in one call.
-- What: admin_tournament_counts(ids) for at most 50 tournament ids: teams by status (pending,
-- confirmed, all but drafts) and slips waiting for review, and teams still pending whose latest
-- slip was rejected (they owe a new slip). Admin only, read only, no audit entry (no personal data:
-- counts per tournament). Uses teams_tournament_id_idx and payments_tournament_id_idx.

begin;

do $$
begin
  if to_regclass('public.payments') is null or to_regclass('public.teams') is null then raise exception 'SQL116 needs sql/101'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payments' and column_name = 'rejected_at') then raise exception 'SQL116 needs SQL105'; end if;
end;
$$;

create or replace function public.admin_tournament_counts(p_ids uuid[])
returns table (
  tournament_id uuid,
  teams_total integer,
  teams_pending integer,
  teams_confirmed integer,
  slips_waiting integer,
  rejected_waiting integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) > 50 then
    raise exception 'TOO_MANY_IDS' using errcode = '22023';
  end if;

  return query
  select t.id,
         (select count(1)::integer from public.teams tm where tm.tournament_id = t.id and tm.status <> 'draft'),
         (select count(1)::integer from public.teams tm where tm.tournament_id = t.id and tm.status = 'pending'),
         (select count(1)::integer from public.teams tm where tm.tournament_id = t.id and tm.status = 'confirmed'),
         (select count(1)::integer from public.payments p where p.tournament_id = t.id and p.status = 'pending'),
         (select count(1)::integer from public.teams tm
           where tm.tournament_id = t.id and tm.status = 'pending'
             and exists (select 1 from public.payments p where p.team_id = tm.id and p.status = 'rejected')
             and not exists (select 1 from public.payments p where p.team_id = tm.id and p.status <> 'rejected'))
  from public.tournaments t
  where t.id = any(p_ids);
end;
$$;

revoke all on function public.admin_tournament_counts(uuid[]) from public, anon, service_role;
grant execute on function public.admin_tournament_counts(uuid[]) to authenticated;

commit;
