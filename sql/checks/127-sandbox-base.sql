-- Sandbox only for SQL127. NEVER run on Staging or Production. The local d126 database holds a short
-- stand-in for guardian_links and the run tables, and no goals or self-tests. On a copy of it run this
-- file (the real guardian_links table and revoke_guardian_link of sql/21), then sql/95, 96, 108 and 109.
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
begin;
drop table public.guardian_links cascade;
drop table public.run_logs cascade;
drop table public.run_goals cascade;
-- SQL108 only checks that this function exists, then replaces it.
create function public.delete_my_athlete_data() returns jsonb language sql as $$ select null::jsonb $$;
create table if not exists public.guardian_links (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references auth.users(id) on delete cascade,
  athlete_id uuid not null references public.athlete_profiles(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  consent_at timestamptz not null,
  consent_version text not null default 'guardian-link-v1',
  requested_at timestamptz not null default now(),
  responded_at timestamptz,
  revoked_at timestamptz,
  unique (guardian_id, athlete_id)
);

create index if not exists guardian_links_guardian_status_idx
  on public.guardian_links (guardian_id, status, requested_at desc);
create index if not exists guardian_links_athlete_status_idx
  on public.guardian_links (athlete_id, status, requested_at desc);

alter table public.guardian_links enable row level security;

drop policy if exists guardian_links_participants_select on public.guardian_links;
create policy guardian_links_participants_select on public.guardian_links for select to authenticated
using (guardian_id = (select auth.uid()) or athlete_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.guardian_links from anon;
revoke all on table public.guardian_links from authenticated;
grant select on table public.guardian_links to authenticated;
create or replace function public.is_accepted_guardian_for(p uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.guardian_links
    where athlete_id = p
      and guardian_id = (select auth.uid())
      and status = 'accepted'
      and consent_at is not null
  );
$$;
create or replace function public.revoke_guardian_link(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_link public.guardian_links%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_link from public.guardian_links where id = p_link_id and guardian_id = auth.uid() for update;
  if not found then raise exception 'GUARDIAN_LINK_NOT_FOUND' using errcode = '42501'; end if;
  update public.guardian_links set status = 'revoked', revoked_at = now() where id = p_link_id;
  if not exists (select 1 from public.guardian_links where athlete_id = v_link.athlete_id and status = 'accepted' and consent_at is not null) then
    update public.athlete_profiles set guardian_consent_at = null, is_public = false
    where user_id = v_link.athlete_id;
  end if;
end;
$$;
grant execute on function public.revoke_guardian_link(uuid) to authenticated;
commit;
