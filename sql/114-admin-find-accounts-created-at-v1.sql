-- 114-admin-find-accounts-created-at-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL113. Apply SQL113 and SQL114 together on Production.
-- Precheck: sql/114-admin-find-accounts-created-at-precheck.sql.
-- Postcheck: sql/114-admin-find-accounts-created-at-postcheck.sql.
-- Rollback: sql/114-admin-find-accounts-created-at-down.sql (back to SQL113's body).
--
-- Why (Staging, 2 Dec 2026, the rolled-back check right after SQL113): admin_find_accounts
-- returns created_at as timestamptz, but profiles.created_at is timestamp without time zone on
-- both projects (the SQL113 sandbox had timestamptz), so every search that found a row failed
-- with "structure of query does not match function result type". Found before any page used it.
-- What: SQL113's function word for word except created_at at time zone 'UTC' (the column
-- defaults to now(), and Supabase sessions run in UTC). No other change.

begin;

do $$
begin
  if to_regprocedure('public.admin_find_accounts(text,uuid,integer)') is null then raise exception 'SQL114 needs SQL113'; end if;
end;
$$;

create or replace function public.admin_find_accounts(p_query text, p_after uuid default null, p_limit integer default 25)
returns table (
  id uuid,
  full_name text,
  display_name text,
  email_masked text,
  role text,
  created_at timestamptz,
  has_athlete_profile boolean,
  is_public boolean,
  organizer_request text,
  deletion_requested_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_kind text;
  v_prefix text;
  v_ids uuid[];
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  if position('@' in v_query) > 0 then
    if char_length(v_query) > 254 or v_query !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'SEARCH_INVALID' using errcode = '22023';
    end if;
    v_kind := 'email';
    select array_agg(p.id order by p.id) into v_ids
    from (
      select p.id from public.profiles p
      where lower(p.email) = lower(v_query) and (p_after is null or p.id > p_after)
      order by p.id limit v_limit
    ) p;
  else
    if char_length(v_query) not between 2 and 60 then
      raise exception 'SEARCH_INVALID' using errcode = '22023';
    end if;
    v_kind := 'name';
    v_prefix := replace(replace(replace(lower(v_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
    -- The pattern goes in as a literal so the planner can use the prefix indexes.
    execute format(
      'select array_agg(x.id order by x.id) from (
         select m.id from (
           select p.id from public.profiles p where lower(p.full_name) like %1$L
           union
           select ap.user_id from public.athlete_profiles ap where lower(ap.display_name) like %1$L
         ) m
         where $1 is null or m.id > $1
         order by m.id limit $2
       ) x', v_prefix)
    into v_ids using p_after, v_limit;
  end if;

  perform audit.write_admin_event(
    'account.search', 'profile', null, 'Admin searched accounts',
    null, jsonb_build_object('kind', v_kind, 'rows', coalesce(array_length(v_ids, 1), 0))
  );

  return query
  select p.id,
         p.full_name,
         ap.display_name,
         case when p.email is null or position('@' in p.email) < 2 then null
              else left(p.email, 1) || '***' || substr(p.email, position('@' in p.email)) end,
         p.role,
         p.created_at at time zone 'UTC',
         ap.user_id is not null,
         coalesce(ap.is_public, false),
         (select r.status from public.organizer_requests r where r.user_id = p.id order by r.created_at desc limit 1),
         (select d.requested_at from public.account_deletion_requests d where d.user_id = p.id and d.completed_at is null)
  from public.profiles p
  left join public.athlete_profiles ap on ap.user_id = p.id
  where p.id = any(coalesce(v_ids, '{}'))
  order by p.id;
end;
$$;

revoke all on function public.admin_find_accounts(text, uuid, integer) from public, anon, service_role;
grant execute on function public.admin_find_accounts(text, uuid, integer) to authenticated;

commit;
