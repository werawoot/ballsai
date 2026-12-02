-- Rollback of SQL117, either project, as postgres. Back to SQL116: admin_tournament_counts of SQL116
-- (counts_fp a3457913 again), no admin_stuck_teams, no SQL117 indexes.

begin;

drop function if exists public.admin_stuck_teams(text, timestamptz, uuid, integer);
drop index if exists public.teams_pending_since_idx;
drop index if exists public.payments_pending_since_idx;
drop index if exists public.payments_rejected_team_idx;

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
