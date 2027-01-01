-- 136-guardian-link-end-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links). Replaces request_guardian_link and revoke_guardian_link; no table, right or saved row changes.
-- Precheck: sql/136-guardian-link-end-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why: what an athlete's profile shows follows the consent the athlete accepted, and nothing else.
--   * the end of an accepted link, with no other accepted one left, still takes the consent back and closes the
--     profile at once, as SQL21 has it;
--   * the end of a request the athlete has not accepted only ends the request;
--   * a link that has already ended stays as it is, so asking twice has the effect of asking once;
--   * asking again for an athlete who is linked already is refused (GUARDIAN_ALREADY_LINKED) and leaves that link
--     accepted. Before, it went back to waiting.
--
-- Two guardians who end their links at the same moment: each ends their own, then waits for the athlete's row
-- before looking for another one, so the second of them sees that none is left. Same order of locks as
-- respond_guardian_link: the link, then the profile.
-- The athlete is found by email through users_instance_id_email_idx, which Supabase keeps on auth.users; every
-- account of a project has the same instance_id (the precheck counts).
-- It stops, changing nothing, when what it finds is not what it was written for. Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
declare
  v_request text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.request_guardian_link(text,boolean)'));
  v_revoke text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.revoke_guardian_link(uuid)'));
begin
  if to_regclass('public.guardian_links') is null or v_request is null or v_revoke is null
     or not exists (select 1 from pg_trigger where tgname = 'athlete_profiles_guardian_consent_guard' and tgrelid = 'public.athlete_profiles'::regclass and tgenabled = 'O') then
    raise exception 'SQL136 needs SQL21 and the consent guard of athlete_profiles';
  end if;
  if v_request not in ('bf71d3b3', '9590e0bd') or v_revoke not in ('89eeaada', 'fe795063') then
    raise exception 'SQL136: a function is not the one this file was written for (% and %)', v_request, v_revoke;
  end if;
  if to_regclass('auth.users_instance_id_email_idx') is null
     or exists (select 1 from auth.users u where u.instance_id is distinct from '00000000-0000-0000-0000-000000000000') then
    raise exception 'SQL136: auth.users is not as expected';
  end if;
  -- From here on only an accepted link closes a profile, so nobody may start without one.
  if exists (
    select 1 from public.athlete_profiles p where p.is_public and p.birth_date > current_date - interval '20 years'
      and not exists (select 1 from public.guardian_links g where g.athlete_id = p.user_id and g.status = 'accepted' and g.consent_at is not null)
  ) then
    raise exception 'SQL136: a public profile of somebody under 20 has no accepted guardian link; settle it first';
  end if;
end;
$$;

create or replace function public.request_guardian_link(p_athlete_email text, p_confirm_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guardian_id uuid := auth.uid();
  v_athlete_id uuid;
  v_link_id uuid;
  v_persona text;
begin
  if v_guardian_id is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_confirm_consent is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  select p.onboarding_persona into v_persona from public.profiles p where p.id = v_guardian_id;
  if coalesce(v_persona, '') <> 'guardian' then raise exception 'GUARDIAN_ROLE_REQUIRED' using errcode = '42501'; end if;
  select u.id into v_athlete_id from auth.users u
  where u.instance_id = '00000000-0000-0000-0000-000000000000' and lower(u.email::text) = lower(trim(p_athlete_email)) limit 1;
  if v_athlete_id is null then raise exception 'ATHLETE_NOT_FOUND'; end if;
  if v_athlete_id = v_guardian_id then raise exception 'CANNOT_LINK_SELF'; end if;
  if not exists (select 1 from public.athlete_profiles a where a.user_id = v_athlete_id) then raise exception 'ATHLETE_PROFILE_REQUIRED'; end if;

  insert into public.guardian_links as l (guardian_id, athlete_id, status, consent_at, consent_version, requested_at, responded_at, revoked_at)
  values (v_guardian_id, v_athlete_id, 'pending', now(), 'guardian-link-v1', now(), null, null)
  on conflict (guardian_id, athlete_id) do update set
    status = 'pending', consent_at = now(), consent_version = 'guardian-link-v1',
    requested_at = now(), responded_at = null, revoked_at = null
  where l.status <> 'accepted'
  returning l.id into v_link_id;
  if v_link_id is null then raise exception 'GUARDIAN_ALREADY_LINKED'; end if;

  perform public.create_notification(v_athlete_id, 'guardian_link', 'มีคำขอเชื่อมบัญชีผู้ปกครอง',
    'โปรดตรวจสอบและตอบรับคำขอในหน้าผู้ปกครอง', '/guardian',
    'guardian_link_request:' || v_link_id::text || ':' || v_athlete_id::text);
  return v_link_id;
end;
$$;

create or replace function public.revoke_guardian_link(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.guardian_links%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_link from public.guardian_links g where g.id = p_link_id and g.guardian_id = auth.uid() for update;
  if not found then raise exception 'GUARDIAN_LINK_NOT_FOUND' using errcode = '42501'; end if;
  if v_link.status not in ('pending', 'accepted') then return; end if;
  update public.guardian_links set status = 'revoked', revoked_at = now() where id = p_link_id;
  if v_link.status <> 'accepted' then return; end if;

  perform 1 from public.athlete_profiles a where a.user_id = v_link.athlete_id for update;
  if not exists (select 1 from public.guardian_links g where g.athlete_id = v_link.athlete_id and g.status = 'accepted' and g.consent_at is not null) then
    update public.athlete_profiles set guardian_consent_at = null, is_public = false
    where user_id = v_link.athlete_id;
  end if;
end;
$$;

-- As SQL21 and SQL50 have them; said again so the file stands on its own.
revoke all on function public.request_guardian_link(text, boolean) from public, anon;
revoke all on function public.revoke_guardian_link(uuid) from public, anon;
grant execute on function public.request_guardian_link(text, boolean) to authenticated;
grant execute on function public.revoke_guardian_link(uuid) to authenticated;

commit;
