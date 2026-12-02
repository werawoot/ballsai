-- 113-admin-find-accounts-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs sql/35 (audit.write_admin_event), sql/89 (organizer_requests), sql/data-deletion-v1.sql.
-- Precheck: sql/113-admin-find-accounts-precheck.sql.
-- Postcheck: sql/113-admin-find-accounts-postcheck.sql.
-- Rollback: sql/113-admin-find-accounts-down.sql.
--
-- Why (owner, 2 Dec 2026): an admin page to look after accounts and roles. The owner's rules:
-- "ค้นด้วยอีเมลเต็ม แสดงแบบปิดบางส่วน" (find an account by its full email, show emails partly
-- hidden; no browsing everyone's email) and "ต้องให้เขากดขอก่อน" (the organizer role is given
-- only through the person's own request, sql/89; no new way to set a role here).
-- profiles had no index on email or name, so a search would read every row nationwide.
-- What:
--   * admin_find_accounts(query, after, limit): admin only. A query with "@" is one full email,
--     matched exactly whatever its case; otherwise it is the start of a name (2 to 60 characters),
--     matched on profiles.full_name or athlete_profiles.display_name. At most 50 rows a call, in
--     id order after `after` (keyset paging). The email leaves the database masked: first letter,
--     "***", the domain. Each row also says the role, whether there is an athlete profile and if
--     it is public, the latest organizer request status, and an open deletion request.
--   * Every search writes admin_audit_logs action account.search: the kind of query and the
--     number of rows, not the query itself (it may be someone's email).
--   * Indexes: lower(email) on profiles; lower(full_name) and lower(display_name) with
--     text_pattern_ops, so a prefix uses them.

begin;

do $$
begin
  if to_regprocedure('audit.write_admin_event(text,text,text,text,jsonb,jsonb)') is null then raise exception 'SQL113 needs sql/35'; end if;
  if to_regclass('public.organizer_requests') is null then raise exception 'SQL113 needs sql/89'; end if;
  if to_regclass('public.account_deletion_requests') is null then raise exception 'SQL113 needs sql/data-deletion-v1.sql'; end if;
end;
$$;

create index if not exists profiles_email_lower_idx on public.profiles (lower(email));
create index if not exists profiles_full_name_prefix_idx on public.profiles (lower(full_name) text_pattern_ops);
create index if not exists athlete_profiles_display_name_prefix_idx on public.athlete_profiles (lower(display_name) text_pattern_ops);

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
         p.created_at,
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
