-- 138-consent-purposes-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21, 22, 63, 123 and 136. No saved row changes, and nothing anybody sees changes, until a version is started.
-- Precheck: sql/138-consent-purposes-precheck.sql. Postcheck: -postcheck.sql. Rollback: -down.sql.
--
-- Why (owner, 1 Jan 2027): three consents, each given and taken back on its own, each with its time and the exact words:
--   training  a guardian follows the child's training and progress; linking needs it, and ending the link takes it back
--   health    how hard a session felt (training_checkins.effort) and the height
--   public    the profile may be open to everybody
-- Under 20 a linked guardian gives health and public; the child, or any linked guardian, takes them back. From 20 the
-- athlete decides alone: health here, public with the switch of their own profile, which is recorded as the consent (with the
-- version that is on when it is saved). What a guardian gave before stays until the athlete takes it back; the end of the link
-- then changes nothing of theirs. A child cannot become 20 by typing another birth date while a guardian is linked.
--
-- The words live in consent_versions, not in the app and not in this file. While none is active everything works exactly as
-- before. start_consent_version(version), run as postgres once the words are approved, switches them on: from then on what has
-- no consent is not kept (effort and height become null) and a child's profile without one is private. Words that were
-- once shown never change; new words are a new version.
--
-- One order of locks everywhere: the guardian link, then the athlete's profile. A consent is changed only while the
-- profile row is held, and a write that needs one waits for it, so nothing slips in beside a withdrawal.
-- Running it twice changes nothing.

begin;
set local lock_timeout = '5s';

do $$
declare
  v_request text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.request_guardian_link(text,boolean)'));
  v_revoke text := (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.revoke_guardian_link(uuid)'));
begin
  if to_regprocedure('public.training_today()') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'training_checkins' and column_name = 'effort')
     or not exists (select 1 from pg_trigger where tgname = 'athlete_profiles_guardian_consent_guard' and tgrelid = 'public.athlete_profiles'::regclass and tgenabled = 'O') then
    raise exception 'SQL138 needs SQL21, 22, 63 and 123';
  end if;
  if v_request is distinct from '9590e0bd' or v_revoke is distinct from 'fe795063' then
    raise exception 'SQL138: a guardian function is not the one of SQL136 (% and %)', v_request, v_revoke;
  end if;
end;
$$;

create table if not exists public.consent_versions (
  version text primary key check (version ~ '^[a-z0-9.-]{3,40}$'),
  -- {"th": {"training": {"title": "", "body": ""}, "health": {...}, "public": {...}}, "en": {...}}
  texts jsonb not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  active boolean not null default false,
  check (not active or started_at is not null)
);
create unique index if not exists consent_versions_one_active_idx on public.consent_versions (active) where active;

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athlete_profiles(user_id) on delete cascade,
  given_by uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('training', 'health', 'public')),
  version text not null references public.consent_versions(version),
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users(id) on delete set null
);
-- One open consent for each person, athlete and purpose; the ones taken back stay as the record.
create unique index if not exists consent_records_open_idx on public.consent_records (athlete_id, given_by, purpose) where withdrawn_at is null;
create index if not exists consent_records_athlete_idx on public.consent_records (athlete_id);
create index if not exists consent_records_given_by_idx on public.consent_records (given_by);
create index if not exists consent_records_withdrawn_by_idx on public.consent_records (withdrawn_by) where withdrawn_by is not null;

alter table public.consent_versions enable row level security;
alter table public.consent_records enable row level security;
revoke all on public.consent_versions, public.consent_records from public, anon, authenticated;
-- No page or call reads either table: the functions below answer. A guardian who only asked would otherwise learn from their own
-- rows whether the athlete is under 20, before the athlete accepted them.

create or replace function public.consent_version_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.started_at is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' or new.version <> old.version or new.texts <> old.texts or new.started_at is distinct from old.started_at then
    raise exception 'CONSENT_VERSION_KEPT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists consent_versions_kept on public.consent_versions;
create trigger consent_versions_kept before update or delete on public.consent_versions
for each row execute function public.consent_version_kept();

-- The version people are asked with now; null while none is active.
create or replace function public.consent_version_now()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select v.version from public.consent_versions v where v.active $$;

create or replace function public.consent_adult(p_birth_date date)
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(p_birth_date <= (public.training_today() - interval '20 years')::date, false) $$;

-- Is there a consent that counts: the athlete's own from 20, or one of a guardian who is linked now (from 20: or was).
create or replace function public.consent_allows(p_athlete_id uuid, p_purpose text, p_birth_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.consent_records c
    where c.athlete_id = p_athlete_id and c.purpose = p_purpose and c.withdrawn_at is null
      and case when c.given_by = c.athlete_id then public.consent_adult(p_birth_date)
        else exists (select 1 from public.guardian_links g where g.guardian_id = c.given_by and g.athlete_id = c.athlete_id
                       and g.consent_at is not null
                       and (g.status = 'accepted' or (g.status = 'revoked' and public.consent_adult(p_birth_date)))) end)
$$;

-- Removes what no consent covers any more. Holds the athlete's profile row until the end of the transaction.
create or replace function public.consent_settle(p_athlete_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.athlete_profiles%rowtype;
begin
  select * into v_profile from public.athlete_profiles p where p.user_id = p_athlete_id for update;
  if not found or public.consent_version_now() is null then return; end if;
  -- The profile first: while it is open without a consent, no other column of it can be saved.
  if v_profile.is_public and not public.consent_adult(v_profile.birth_date)
     and not public.consent_allows(p_athlete_id, 'public', v_profile.birth_date) then
    update public.athlete_profiles set is_public = false where user_id = p_athlete_id;
  end if;
  if not public.consent_allows(p_athlete_id, 'health', v_profile.birth_date) then
    update public.athlete_profiles set height_cm = null where user_id = p_athlete_id and height_cm is not null;
    update public.training_checkins set effort = null where athlete_id = p_athlete_id and effort is not null;
  end if;
end;
$$;

-- A session is always saved; how hard it felt only with the consent.
create or replace function public.training_checkins_health_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_born date;
begin
  if public.consent_version_now() is null then return new; end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = new.athlete_id for share;
  if not public.consent_allows(new.athlete_id, 'health', v_born) then new.effort := null; end if;
  return new;
end;
$$;
drop trigger if exists training_checkins_health_consent on public.training_checkins;
create trigger training_checkins_health_consent before insert or update of effort on public.training_checkins
for each row when (new.effort is not null) execute function public.training_checkins_health_consent();

-- Runs after athlete_profiles_guardian_consent_guard (triggers run by name), so a missing link is still said first.
create or replace function public.athlete_profiles_purpose_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.consent_version_now() is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.user_id = auth.uid() and old.birth_date is not null and not public.consent_adult(old.birth_date) and public.consent_adult(new.birth_date)
       and exists (select 1 from public.guardian_links g where g.athlete_id = new.user_id and g.status = 'accepted') then
      raise exception 'BIRTH_DATE_GUARDIAN_LINKED' using errcode = 'P0001';
    end if;
    -- revoke_guardian_link (SQL136) closes the profile together with the guardian's consent. From 20 it is not the guardian's to close.
    if old.is_public and not new.is_public and old.guardian_consent_at is not null and new.guardian_consent_at is null
       and new.user_id is distinct from auth.uid() and public.consent_adult(new.birth_date) then
      new.is_public := true;
    end if;
  end if;
  if new.height_cm is not null and not public.consent_allows(new.user_id, 'health', new.birth_date) then new.height_cm := null; end if;
  if new.is_public and not public.consent_adult(new.birth_date) and not public.consent_allows(new.user_id, 'public', new.birth_date) then
    raise exception 'PUBLIC_REQUIRES_CONSENT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists athlete_profiles_purpose_consent on public.athlete_profiles;
create trigger athlete_profiles_purpose_consent before insert or update of is_public, birth_date, height_cm on public.athlete_profiles
for each row execute function public.athlete_profiles_purpose_consent();

-- From 20, opening one's own profile is the consent and closing it takes it back. A new birth date may take away who gave it.
create or replace function public.athlete_profiles_purpose_recorded()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version text := public.consent_version_now();
  v_was_public boolean := case when tg_op = 'UPDATE' then old.is_public else false end;
begin
  if v_version is null then return null; end if;
  if public.consent_adult(new.birth_date) and new.is_public is distinct from v_was_public then
    if new.is_public and new.user_id = auth.uid() then
      insert into public.consent_records (athlete_id, given_by, purpose, version) values (new.user_id, new.user_id, 'public', v_version)
      on conflict (athlete_id, given_by, purpose) where withdrawn_at is null do nothing;
    elsif not new.is_public then
      update public.consent_records set withdrawn_at = now(), withdrawn_by = auth.uid()
      where athlete_id = new.user_id and purpose = 'public' and withdrawn_at is null;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.birth_date is distinct from old.birth_date then perform public.consent_settle(new.user_id); end if;
  return null;
end;
$$;
drop trigger if exists athlete_profiles_purpose_recorded on public.athlete_profiles;
create trigger athlete_profiles_purpose_recorded after insert or update of is_public, birth_date on public.athlete_profiles
for each row execute function public.athlete_profiles_purpose_recorded();

-- A link that ends, or is declined, takes back everything that guardian gave; once the athlete is 20, only the first box.
create or replace function public.guardian_links_consent_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_born date;
begin
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = new.athlete_id for update;
  update public.consent_records set withdrawn_at = now(), withdrawn_by = auth.uid()
  where athlete_id = new.athlete_id and given_by = new.guardian_id and withdrawn_at is null
    and (purpose = 'training' or old.status = 'pending' or not public.consent_adult(v_born));
  perform public.consent_settle(new.athlete_id);
  return null;
end;
$$;
drop trigger if exists guardian_links_consent_end on public.guardian_links;
create trigger guardian_links_consent_end after update of status on public.guardian_links
for each row when (old.status in ('pending', 'accepted') and new.status not in ('pending', 'accepted'))
execute function public.guardian_links_consent_end();

-- A guardian asks to be linked, with the words they saw and the boxes they ticked. Nothing counts before the child accepts.
-- It answers the same whatever the athlete's age: from 20 only the first box is kept, and the page of the linked guardian says so.
create or replace function public.request_guardian_link_with_consents(p_athlete_email text, p_version text, p_health boolean, p_public boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_link uuid;
  v_athlete uuid;
  v_born date;
begin
  if public.consent_version_now() is distinct from p_version or p_version is null then raise exception 'CONSENT_TEXT_CHANGED' using errcode = 'P0001'; end if;
  v_link := public.request_guardian_link(p_athlete_email, true);
  update public.guardian_links set consent_version = p_version where id = v_link returning athlete_id into v_athlete;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = v_athlete for update;
  update public.consent_records set withdrawn_at = now(), withdrawn_by = v_me
  where athlete_id = v_athlete and given_by = v_me and withdrawn_at is null;
  insert into public.consent_records (athlete_id, given_by, purpose, version)
  select v_athlete, v_me, box.purpose, p_version
  from (values ('training', true), ('health', p_health is true), ('public', p_public is true)) as box(purpose, ticked)
  where box.ticked and (box.purpose = 'training' or not public.consent_adult(v_born));
  return v_link;
end;
$$;

-- Gives or takes back health or public for one athlete.
create or replace function public.set_consent(p_athlete_id uuid, p_purpose text, p_given boolean, p_version text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_version text := public.consent_version_now();
  v_born date;
  v_adult boolean;
begin
  if v_me is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if v_version is null then raise exception 'CONSENT_NOT_OPEN' using errcode = 'P0001'; end if;
  if p_given is null or p_purpose is null or p_purpose not in ('health', 'public') then raise exception 'CONSENT_INVALID' using errcode = '22023'; end if;
  if v_me is distinct from p_athlete_id then
    perform 1 from public.guardian_links g where g.guardian_id = v_me and g.athlete_id = p_athlete_id and g.status = 'accepted' and g.consent_at is not null for share;
    if not found then raise exception 'CONSENT_NOT_ALLOWED' using errcode = '42501'; end if;
  end if;
  select p.birth_date into v_born from public.athlete_profiles p where p.user_id = p_athlete_id for update;
  if not found then raise exception 'CONSENT_NOT_ALLOWED' using errcode = '42501'; end if;
  v_adult := public.consent_adult(v_born);
  -- From 20 it is the athlete's alone, and public is the switch of the profile. Under 20 a child may take back, not give.
  if (v_adult and (v_me <> p_athlete_id or p_purpose = 'public')) or (not v_adult and v_me = p_athlete_id and p_given) then
    raise exception 'CONSENT_NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_given then
    if p_version is distinct from v_version then raise exception 'CONSENT_TEXT_CHANGED' using errcode = 'P0001'; end if;
    insert into public.consent_records (athlete_id, given_by, purpose, version) values (p_athlete_id, v_me, p_purpose, v_version)
    on conflict (athlete_id, given_by, purpose) where withdrawn_at is null do nothing;
  else
    -- With more than one guardian, one is enough to take it back.
    update public.consent_records set withdrawn_at = now(), withdrawn_by = v_me
    where athlete_id = p_athlete_id and purpose = p_purpose and withdrawn_at is null;
    perform public.consent_settle(p_athlete_id);
  end if;
end;
$$;

-- What a page needs to ask: the words, and how it stands for these athletes (oneself and linked children). Null while none is active.
create or replace function public.consent_form(p_athlete_ids uuid[] default '{}')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('version', v.version, 'texts', v.texts, 'people', coalesce((
    select jsonb_object_agg(p.user_id, jsonb_build_object(
      'adult', public.consent_adult(p.birth_date),
      'health', public.consent_allows(p.user_id, 'health', p.birth_date),
      'public', case when public.consent_adult(p.birth_date) then p.is_public else public.consent_allows(p.user_id, 'public', p.birth_date) end))
    from public.athlete_profiles p
    where p.user_id = any (p_athlete_ids)
      and (p.user_id = auth.uid() or exists (select 1 from public.guardian_links g where g.guardian_id = auth.uid() and g.athlete_id = p.user_id
                                               and g.status = 'accepted' and g.consent_at is not null))
  ), '{}'::jsonb))
  from public.consent_versions v where v.active and auth.uid() is not null
$$;

-- As postgres, once the words are approved. It DELETES every effort and height no consent covers, and closes the profiles of
-- those under 20 without one; adults who opened theirs themselves stay open. The old request without boxes stops working, and
-- those still waiting for the athlete end: they never said what the words say now. Until it is done nobody can save a session or
-- a profile (5 to 20 seconds among 100,000 athletes with 200,000 to a million efforts), so run it at a quiet hour.
create or replace function public.start_consent_version(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texts jsonb;
begin
  select v.texts into v_texts from public.consent_versions v where v.version = p_version;
  if not found then raise exception 'CONSENT_VERSION_NOT_FOUND'; end if;
  if exists (
    select 1 from unnest(array['th', 'en']) l(lang), unnest(array['training', 'health', 'public']) b(purpose), unnest(array['title', 'body']) f(field)
    where coalesce(trim(v_texts #>> array[l.lang, b.purpose, f.field]), '') = ''
  ) then raise exception 'CONSENT_TEXT_MISSING'; end if;
  -- Nobody writes a session or a profile between the switch and the cleaning.
  lock table public.guardian_links, public.athlete_profiles, public.training_checkins in share row exclusive mode;
  update public.consent_versions set active = false where active and version <> p_version;
  update public.consent_versions set active = true, started_at = coalesce(started_at, now()) where version = p_version;
  revoke execute on function public.request_guardian_link(text, boolean) from authenticated;
  update public.guardian_links set status = 'revoked', revoked_at = now() where status = 'pending' and consent_version = 'guardian-link-v1';
  update public.training_checkins c set effort = null from public.athlete_profiles p
  where c.effort is not null and p.user_id = c.athlete_id and not public.consent_allows(p.user_id, 'health', p.birth_date);
  update public.athlete_profiles p set is_public = false
  where p.is_public and not public.consent_adult(p.birth_date) and not public.consent_allows(p.user_id, 'public', p.birth_date);
  update public.athlete_profiles p set height_cm = null
  where p.height_cm is not null and not public.consent_allows(p.user_id, 'health', p.birth_date);
end;
$$;

revoke all on function public.consent_version_kept(), public.consent_version_now(), public.consent_adult(date), public.consent_allows(uuid, text, date),
  public.consent_settle(uuid), public.training_checkins_health_consent(), public.athlete_profiles_purpose_consent(), public.athlete_profiles_purpose_recorded(),
  public.guardian_links_consent_end(), public.start_consent_version(text) from public, anon, authenticated;
revoke all on function public.request_guardian_link_with_consents(text, text, boolean, boolean), public.set_consent(uuid, text, boolean, text), public.consent_form(uuid[]) from public, anon;
grant execute on function public.request_guardian_link_with_consents(text, text, boolean, boolean), public.set_consent(uuid, text, boolean, text), public.consent_form(uuid[]) to authenticated;

commit;
