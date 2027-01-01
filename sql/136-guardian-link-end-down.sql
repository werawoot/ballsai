-- Rollback of SQL136, as postgres, on the project it was applied to. Puts back the two functions exactly as SQL21 has them.
-- No link, consent or profile is changed.

begin;
set local lock_timeout = '5s';

create or replace function public.request_guardian_link(p_athlete_email text, p_confirm_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_guardian_id uuid := auth.uid();
  v_athlete_id uuid;
  v_link_id uuid;
  v_persona text;
begin
  if v_guardian_id is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_confirm_consent is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  select onboarding_persona into v_persona from public.profiles where id = v_guardian_id;
  if coalesce(v_persona, '') <> 'guardian' then raise exception 'GUARDIAN_ROLE_REQUIRED' using errcode = '42501'; end if;
  select id into v_athlete_id from auth.users where lower(email) = lower(trim(p_athlete_email)) limit 1;
  if v_athlete_id is null then raise exception 'ATHLETE_NOT_FOUND'; end if;
  if v_athlete_id = v_guardian_id then raise exception 'CANNOT_LINK_SELF'; end if;
  if not exists (select 1 from public.athlete_profiles where user_id = v_athlete_id) then raise exception 'ATHLETE_PROFILE_REQUIRED'; end if;

  insert into public.guardian_links (guardian_id, athlete_id, status, consent_at, consent_version, requested_at, responded_at, revoked_at)
  values (v_guardian_id, v_athlete_id, 'pending', now(), 'guardian-link-v1', now(), null, null)
  on conflict (guardian_id, athlete_id) do update set
    status = 'pending', consent_at = now(), consent_version = 'guardian-link-v1',
    requested_at = now(), responded_at = null, revoked_at = null
  returning id into v_link_id;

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

commit;
