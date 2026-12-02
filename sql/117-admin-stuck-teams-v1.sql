-- 117-admin-stuck-teams-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL116. Apply SQL116 and SQL117 together on Production.
-- Precheck: sql/117-admin-stuck-teams-precheck.sql.
-- Postcheck: sql/117-admin-stuck-teams-postcheck.sql.
-- Rollback: sql/117-admin-stuck-teams-down.sql (back to SQL116).
--
-- Why (code review of SQL116 and /admin/tournaments, 2 Dec 2026; owner's part 3: "ทีมที่รอสลิปนานเกิน
-- X วัน สลิปที่ถูกปฏิเสธ เพื่อช่วยผู้จัดที่ติดขัด"):
--   * A team that registered and never sent a slip appeared nowhere, though the Command Center
--     counts it and links to the page.
--   * The rejected list was paged over rejected payments and then filtered in the app, so a page
--     could show nothing while later pages had teams, and rejected payments grow without limit.
--   * No index served the rejected list or the pending queues in the order the page reads them.
-- What:
--   * admin_stuck_teams(kind, after_at, after_id, limit): admin only, read only. Three queues of
--     pending teams, each oldest first and keyset paged on (since, team id), at most 50 a call:
--       no_slip   - no payment at all; since = when the team registered;
--       waiting   - an open (pending) slip waiting for the organizer; since = when it was sent;
--       rejected  - every slip rejected, no new one; since = the latest rejection.
--     Each row: team, tournament, organizer name, coach name, since, amount and reason of the slip.
--   * admin_tournament_counts: the same columns and rules as SQL116, counted in one pass per table;
--     a missing id list now raises INVALID_IDS, not TOO_MANY_IDS.
--   * Indexes: pending teams by (created_at, id); pending and rejected payments by (team_id, ...).

begin;

do $$
begin
  if to_regprocedure('public.admin_tournament_counts(uuid[])') is null then raise exception 'SQL117 needs SQL116'; end if;
end;
$$;

create index if not exists teams_pending_since_idx on public.teams (created_at, id) where status = 'pending';
create index if not exists payments_pending_since_idx on public.payments (created_at, id) where status = 'pending';
create index if not exists payments_rejected_team_idx on public.payments (team_id, rejected_at) where status = 'rejected';

create or replace function public.admin_stuck_teams(
  p_kind text,
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 25
)
returns table (
  team_id uuid,
  team_name text,
  tournament_id uuid,
  tournament_name text,
  organizer_name text,
  coach_name text,
  since timestamptz,
  amount numeric,
  rejection_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('no_slip', 'waiting', 'rejected') then
    raise exception 'INVALID_KIND' using errcode = '22023';
  end if;

  return query
  with picked as (
    select x.team_id, x.since, x.payment_id from (
      -- Registered, never paid: pending teams with no payment, by when they registered.
      select tm.id as team_id, tm.created_at::timestamptz as since, null::uuid as payment_id
      from public.teams tm
      where p_kind = 'no_slip' and tm.status = 'pending'
        and not exists (select 1 from public.payments p where p.team_id = tm.id)
        and (p_after_at is null or (tm.created_at::timestamptz, tm.id) > (p_after_at, p_after_id))
      union all
      -- A slip waiting for the organizer, by when it was sent.
      select p.team_id, p.created_at::timestamptz, p.id
      from public.payments p
      join public.teams tm on tm.id = p.team_id and tm.status = 'pending'
      where p_kind = 'waiting' and p.status = 'pending'
        and (p_after_at is null or (p.created_at::timestamptz, p.team_id) > (p_after_at, p_after_id))
      union all
      -- Every slip rejected and no new one: by the latest rejection.
      select tm.id, r.rejected_at, r.id
      from public.teams tm
      cross join lateral (
        select p.id, p.rejected_at from public.payments p
        where p.team_id = tm.id and p.status = 'rejected'
        order by p.rejected_at desc nulls last limit 1
      ) r
      where p_kind = 'rejected' and tm.status = 'pending'
        and not exists (select 1 from public.payments p where p.team_id = tm.id and p.status <> 'rejected')
        and r.rejected_at is not null
        and (p_after_at is null or (r.rejected_at, tm.id) > (p_after_at, p_after_id))
    ) x
    order by x.since, x.team_id
    limit v_limit
  )
  select tm.id, tm.name, t.id, t.name,
         nullif(btrim(org.full_name), ''),
         nullif(btrim(coach.full_name), ''),
         picked.since,
         pay.amount::numeric,
         pay.rejection_reason
  from picked
  join public.teams tm on tm.id = picked.team_id
  left join public.tournaments t on t.id = tm.tournament_id
  left join public.profiles org on org.id = t.organizer_id
  left join public.profiles coach on coach.id = tm.created_by
  left join public.payments pay on pay.id = picked.payment_id
  order by picked.since, picked.team_id;
end;
$$;

revoke all on function public.admin_stuck_teams(text, timestamptz, uuid, integer) from public, anon, service_role;
grant execute on function public.admin_stuck_teams(text, timestamptz, uuid, integer) to authenticated;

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
  if p_ids is null then
    raise exception 'INVALID_IDS' using errcode = '22023';
  end if;
  if cardinality(p_ids) > 50 then
    raise exception 'TOO_MANY_IDS' using errcode = '22023';
  end if;

  return query
  with team_counts as (
    select tm.tournament_id,
           count(1) filter (where tm.status <> 'draft') as total,
           count(1) filter (where tm.status = 'pending') as pending,
           count(1) filter (where tm.status = 'confirmed') as confirmed,
           count(1) filter (where tm.status = 'pending'
             and exists (select 1 from public.payments p where p.team_id = tm.id and p.status = 'rejected')
             and not exists (select 1 from public.payments p where p.team_id = tm.id and p.status <> 'rejected')) as owing
    from public.teams tm
    where tm.tournament_id = any(p_ids)
    group by tm.tournament_id
  ), slip_counts as (
    select p.tournament_id, count(1) as waiting
    from public.payments p
    where p.tournament_id = any(p_ids) and p.status = 'pending'
    group by p.tournament_id
  )
  select t.id,
         coalesce(tc.total, 0)::integer,
         coalesce(tc.pending, 0)::integer,
         coalesce(tc.confirmed, 0)::integer,
         coalesce(sc.waiting, 0)::integer,
         coalesce(tc.owing, 0)::integer
  from public.tournaments t
  left join team_counts tc on tc.tournament_id = t.id
  left join slip_counts sc on sc.tournament_id = t.id
  where t.id = any(p_ids);
end;
$$;

revoke all on function public.admin_tournament_counts(uuid[]) from public, anon, service_role;
grant execute on function public.admin_tournament_counts(uuid[]) to authenticated;

commit;
