-- 139-data-retention-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL73 (coach_athlete_notes), SQL63 (training_today), SQL108 (delete_my_athlete_data),
-- SQL120 (the 'account_notice' notification).
-- Precheck: sql/139-data-retention-precheck.sql. Postcheck: sql/139-data-retention-postcheck.sql.
-- Rollback: sql/139-data-retention-down.sql. This file deletes nothing: sql/139-data-retention-schedule.sql, run after
-- it with its own approval, starts the clock. What the next run would do: select public.retention_preview();
--
-- Why (owner, 1 Jan 2027, the retention periods; 2 Jan 2027, "เริ่มทำระบบลบข้อมูลตามกำหนดเลยครับ"; T69): what we no longer need is
-- deleted by itself, every night, with nobody doing it by hand.
--   * Coach notes: when their 12 months end (until now they were hidden, and deleted only when a coach wrote a new one).
--   * Payment slips: the file goes one year after the competition ends, and never sooner than a year after it was sent.
--     The payment itself (team, amount, status) stays. A file no payment points to goes a year after it was sent.
--   * A child under 11 whom no guardian has confirmed: everything, 30 days after the first night it was so. The bell tells them
--     that night and again 7 days before, and by then tells a guardian whose request still waits. Confirming, or correcting the birth
--     date, stops the clock. The data is erased by the same function as the person's own "delete my data" button, then the
--     photos, then the sign-in account. An account with other work in it (organizer, admin, a team, a tournament, a venue, an
--     organization, a booking, a payment, a child of its own) is never touched: that birth date is a mistake, the bell asks them
--     once to look at it, and retention_preview() counts it. Nor is one whose account something else holds on to: it is tried
--     before anything goes. A profile without a birth date is not known to be a child's, so the clock does not see it.
-- How: SQL cannot remove a stored file, and this project keeps no service role key. So a run lists the files that are due in
-- retention_files and asks the Storage API to delete them (pg_net) with the site's public key; two policies let that key
-- delete a file on the list, and nothing else. The next run sees that the file is gone and forgets its name.
-- A run is small and safe to repeat; two never work at once; one child that fails stops nobody else. retention_days keeps
-- totals a day, and nothing about whom.
-- Safe to run twice.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.guardian_links') is null or to_regclass('public.coach_athlete_notes') is null or to_regclass('public.account_deletion_requests') is null
     or to_regprocedure('public.training_today()') is null or to_regprocedure('public.delete_my_athlete_data()') is null
     or to_regprocedure('public.create_notification(uuid,text,text,text,text,text)') is null
     or to_regprocedure('storage.allow_any_operation(text[])') is null then
    raise exception 'SQL139 needs SQL21, SQL63, SQL73, SQL108 and the current Supabase Storage';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notifications_notification_type_check' and pg_get_constraintdef(oid) like '%account_notice%') then
    raise exception 'SQL139 needs SQL120 (account_notice)';
  end if;
end;
$$;

create index if not exists athlete_profiles_birth_date_idx on public.athlete_profiles (birth_date);

-- Where the files are: this project's address and its public key, the one every visitor's browser already has.
create table if not exists public.retention_storage (
  id boolean primary key default true check (id),
  api_url text not null check (api_url ~ '^https://[a-z0-9]+\.supabase\.co$'),
  public_key text not null
);
-- Files to delete. A row goes as soon as the file is gone.
create table if not exists public.retention_files (
  bucket_id text not null,
  name text not null,
  asked_at timestamptz,
  tries integer not null default 0,
  primary key (bucket_id, name)
);
-- Children under 11 without a confirmed guardian, since the first night it was so.
create table if not exists public.retention_waits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  since date not null,
  -- The day they were told for the last time. Nothing is deleted sooner than seven days after it, however late that was.
  warned_on date,
  erased_at timestamptz,
  tries integer not null default 0
);
-- Totals a day: whether it works, and nothing about whom.
create table if not exists public.retention_days (
  day date primary key,
  notes integer not null default 0,
  slips integer not null default 0,
  photos integer not null default 0,
  children integer not null default 0,
  accounts integer not null default 0,
  failed integer not null default 0
);
-- No page reads or writes these tables.
alter table public.retention_storage enable row level security;
alter table public.retention_files enable row level security;
alter table public.retention_waits enable row level security;
alter table public.retention_days enable row level security;
revoke all on public.retention_storage, public.retention_files, public.retention_waits, public.retention_days from public, anon, authenticated;

-- Slip files past their year. created_at is when it was sent; a competition without dates counts from there.
create or replace function public.retention_slips_due()
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'slips' and (o.created_at at time zone 'Asia/Bangkok')::date <= (public.training_today() - interval '1 year')::date
    and not exists (select 1 from public.payments p join public.tournaments t on t.id = p.tournament_id
                    where p.slip_url = o.name and coalesce(t.end_date, t.start_date) > (public.training_today() - interval '1 year')::date);
$$;

-- An account with other people's or other roles' records in it: never deleted by the clock. In plpgsql because it is asked once a
-- child, and the plan is then kept.
create or replace function public.retention_keeps(p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (select 1 from public.profiles x where x.id = p_user and x.role in ('admin', 'organizer'))
    or exists (select 1 from public.tournaments x where x.organizer_id = p_user)
    or exists (select 1 from public.teams x where x.created_by = p_user)
    or exists (select 1 from public.team_staff x where x.user_id = p_user)
    or exists (select 1 from public.payments x where x.user_id = p_user)
    or exists (select 1 from public.venue_profiles x where x.owner_id = p_user)
    or exists (select 1 from public.sponsor_profiles x where x.owner_id = p_user)
    or exists (select 1 from public.coach_skill_assessments x where x.coach_id = p_user)
    or exists (select 1 from public.match_result_submissions x where x.requested_by = p_user)
    or exists (select 1 from public.organizations x where x.owner_id = p_user)
    or exists (select 1 from public.venue_booking_requests x where x.requester_id = p_user)
    or exists (select 1 from public.coach_attestations x where x.coach_id = p_user)
    or exists (select 1 from public.match_plans x where x.created_by = p_user)
    -- A child of its own, now or before. A request nobody accepted is not one.
    or exists (select 1 from public.guardian_links x where x.guardian_id = p_user and (x.status = 'accepted' or (x.status = 'revoked' and x.responded_at is not null)));
end;
$$;

-- Under 11 today, and no guardian has confirmed: the rule of SQL127 and SQL134. A view, so one child and all of them are both quick.
create or replace view public.retention_children with (security_invoker = true) as
  select p.user_id from public.athlete_profiles p
  where p.birth_date > (public.training_today() - interval '11 years')::date
    and not exists (select 1 from public.guardian_links g where g.athlete_id = p.user_id and g.status = 'accepted' and g.consent_at is not null);
revoke all on public.retention_children from public, anon, authenticated, service_role;

-- Whether a file is on the list. The two policies below ask it, for the Storage API's delete only.
create or replace function public.retention_file_due(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.retention_files f where f.bucket_id = p_bucket and f.name = p_name) $$;

drop policy if exists retention_due_read on storage.objects;
create policy retention_due_read on storage.objects for select to anon
  using (storage.allow_any_operation(array['object.delete_many']) and public.retention_file_due(bucket_id, name));
drop policy if exists retention_due_delete on storage.objects;
create policy retention_due_delete on storage.objects for delete to anon
  using (storage.allow_any_operation(array['object.delete_many']) and public.retention_file_due(bucket_id, name));

-- What the next run would find. Reads only.
create or replace function public.retention_preview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'notes_due', (select count(1) from public.coach_athlete_notes n where n.expires_at <= now()),
    'slips_due', (select count(1) from public.retention_slips_due() s where not public.retention_file_due('slips', s.name)),
    'children_waiting', (select count(1) from public.retention_children c where not public.retention_keeps(c.user_id)),
    'children_stuck', (select count(1) from public.retention_waits w where w.erased_at is null and w.tries >= 3),
    'children_due', (select count(1) from public.retention_waits w where w.erased_at is null and w.warned_on + 7 <= public.training_today()),
    'children_kept', (select count(1) from public.retention_children c where public.retention_keeps(c.user_id)),
    'accounts_left', (select count(1) from public.retention_waits w where w.erased_at is not null),
    'files_left', (select count(1) from public.retention_files),
    'files_stuck', (select count(1) from public.retention_files f where f.tries >= 3));
$$;

-- What the bell tells a child, and on the last time a guardian whose request the child has not accepted.
create or replace function public.retention_tell(p_user uuid, p_day date, p_last boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by text := extract(day from p_day)::integer || ' ' || (array['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'])[extract(month from p_day)::integer]
    || ' ' || (extract(year from p_day)::integer + 543);
  v_key text := 'retention:' || p_user || ':' || p_day || case when p_last then ':last' else ':first' end;
begin
  perform public.create_notification(p_user, 'account_notice', 'ให้ผู้ปกครองยืนยันก่อนวันที่ ' || v_by,
    'อายุต่ำกว่า 11 ปี ต้องมีผู้ปกครองยืนยัน ถ้ายังไม่มี เราจะลบบัญชีและข้อมูลนี้ตั้งแต่วันที่ ' || v_by || ' ถ้าวันเกิดผิด แก้ได้ที่โปรไฟล์', '/profile', v_key);
  if p_last then
    perform public.create_notification(g.guardian_id, 'account_notice', 'ลูกยังไม่ได้กดยอมรับคำขอของคุณ',
      'ให้ลูกเปิดบัญชีของตัวเองแล้วกดยอมรับก่อนวันที่ ' || v_by || ' ไม่อย่างนั้นบัญชีและข้อมูลของลูกจะถูกลบ', '/guardian', v_key || ':' || g.guardian_id)
    from public.guardian_links g where g.athlete_id = p_user and g.status = 'pending';
  end if;
end;
$$;

-- The clock of each child. Returns how many it failed for; one that failed has not been told, so its clock has not moved.
create or replace function public.retention_mark_children()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.training_today();
  v_user uuid;
  v_failed integer := 0;
begin
  -- Confirmed, corrected or older now; or erased, and back with a new profile, which has its own 30 days.
  delete from public.retention_waits w
  where (w.erased_at is null and (w.user_id not in (select c.user_id from public.retention_children c) or public.retention_keeps(w.user_id)))
     or (w.erased_at is not null and exists (select 1 from public.athlete_profiles p where p.user_id = w.user_id));

  for v_user in
    select c.user_id from public.retention_children c
    where not exists (select 1 from public.retention_waits w where w.user_id = c.user_id)
      and not exists (select 1 from public.notifications n where n.source_key = 'retention_check:' || c.user_id)
    limit 5000
  loop
    begin
      if public.retention_keeps(v_user) then
        perform public.create_notification(v_user, 'account_notice', 'ตรวจวันเกิดในโปรไฟล์ของคุณ',
          'วันเกิดที่ใส่ไว้คืออายุต่ำกว่า 11 ปี ถ้าไม่ถูก แก้ได้ที่โปรไฟล์', '/profile', 'retention_check:' || v_user);
      else
        insert into public.retention_waits (user_id, since) values (v_user, v_today);
        perform public.retention_tell(v_user, v_today + 30, false);
      end if;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'retention: a child was not told, %', sqlstate;
    end;
  end loop;

  for v_user in
    select w.user_id from public.retention_waits w where w.erased_at is null and w.warned_on is null and w.since <= v_today - 23 order by w.since limit 5000
  loop
    begin
      update public.retention_waits w set warned_on = v_today where w.user_id = v_user;
      perform public.retention_tell(v_user, v_today + 7, true);
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'retention: a child was not warned, %', sqlstate;
    end;
  end loop;
  return v_failed;
end;
$$;

-- The photos and clips of a child that are still stored go on the list. Returns whether there are any.
create or replace function public.retention_list_photos(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.retention_files (bucket_id, name)
  select o.bucket_id, o.name from storage.objects o
  where o.bucket_id in ('athlete-avatars', 'athlete-highlights') and o.name like p_user::text || '/%'
  on conflict do nothing;
  return exists (select 1 from storage.objects o where o.bucket_id in ('athlete-avatars', 'athlete-highlights') and o.name like p_user::text || '/%');
end;
$$;

-- One child whose 30 days are over. Says no when a guardian confirmed at this very moment.
create or replace function public.retention_erase_child(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The links first, as respond_guardian_link does: an answer being given now is waited for, and counts.
  perform 1 from public.guardian_links g where g.athlete_id = p_user for update;
  perform 1 from public.athlete_profiles p where p.user_id = p_user for update;
  if public.retention_keeps(p_user) or not exists (select 1 from public.retention_children c where c.user_id = p_user) then return false; end if;
  perform public.retention_list_photos(p_user);
  -- As if the child had pressed the button: one way to delete, kept right in one place.
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform public.delete_my_athlete_data();
  perform set_config('request.jwt.claim.sub', '', true);
  -- Would the account go too? Tried and undone here: if something holds on to it, this fails and nothing has been erased.
  begin
    delete from auth.users u where u.id = p_user;
    raise exception 'RETENTION_TRIED' using errcode = 'RT139';
  exception when sqlstate 'RT139' then null;
  end;
  update public.retention_waits w set erased_at = now(), tries = 0 where w.user_id = p_user;
  return true;
end;
$$;

create or replace function public.run_data_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.training_today();
  v_storage public.retention_storage%rowtype;
  v_total public.retention_days%rowtype;
  v_child uuid;
  v record;
begin
  -- One at a time: a run that overlaps another leaves.
  if not pg_try_advisory_xact_lock(hashtext('run_data_retention')) then return jsonb_build_object('busy', true); end if;
  select * into v_storage from public.retention_storage;
  if not found then raise exception 'RETENTION_STORAGE_MISSING: see sql/139-data-retention-schedule.sql'; end if;
  v_total.notes := 0; v_total.children := 0; v_total.accounts := 0; v_total.failed := 0;

  -- Files the Storage API has deleted since the last run.
  with gone as (
    delete from public.retention_files f
    where not exists (select 1 from storage.objects o where o.bucket_id = f.bucket_id and o.name = f.name) returning f.bucket_id
  ) select count(1) filter (where bucket_id = 'slips'), count(1) filter (where bucket_id <> 'slips') into v_total.slips, v_total.photos from gone;

  delete from public.coach_athlete_notes n
  where n.id in (select d.id from public.coach_athlete_notes d where d.expires_at <= now() order by d.expires_at limit 5000 for update skip locked);
  get diagnostics v_total.notes = row_count;

  -- The list follows the dates: a competition that was moved takes its slips off it.
  delete from public.retention_files f where f.bucket_id = 'slips' and f.name not in (select s.name from public.retention_slips_due() s);
  insert into public.retention_files (bucket_id, name)
  select 'slips', s.name from public.retention_slips_due() s where not public.retention_file_due('slips', s.name) limit 1000
  on conflict do nothing;

  v_total.failed := public.retention_mark_children();
  for v_child in
    select w.user_id from public.retention_waits w where w.erased_at is null and w.warned_on + 7 <= v_today order by w.tries, w.since limit 50
  loop
    begin
      if public.retention_erase_child(v_child) then v_total.children := v_total.children + 1; end if;
    exception when others then
      v_total.failed := v_total.failed + 1;
      raise warning 'retention: a child was not erased, %', sqlstate;
      update public.retention_waits w set tries = w.tries + 1 where w.user_id = v_child;
    end;
  end loop;

  -- The sign-in account, once no photo of it is stored. One that cannot go is tried again every run, and is in the admin's list
  -- (/admin/deletions), where the erasure above has put it.
  for v_child in
    select w.user_id from public.retention_waits w where w.erased_at is not null order by w.tries, w.erased_at limit 200
  loop
    begin
      if public.retention_keeps(v_child) then
        delete from public.retention_waits w where w.user_id = v_child;
      elsif not public.retention_list_photos(v_child) then
        delete from auth.users u where u.id = v_child;
        v_total.accounts := v_total.accounts + 1;
      end if;
    exception when others then
      v_total.failed := v_total.failed + 1;
      raise warning 'retention: an account was not removed, %', sqlstate;
      update public.retention_waits w set tries = w.tries + 1 where w.user_id = v_child;
    end;
  end loop;

  -- Ask for the files: a hundred a request, a thousand a run, the longest waiting first.
  for v in
    with picked as (
      select f.bucket_id, f.name from public.retention_files f
      where f.asked_at is null or f.asked_at < now() - interval '5 minutes' order by f.asked_at nulls first, f.bucket_id, f.name limit 1000
    ), asked as (
      update public.retention_files f set asked_at = now(), tries = f.tries + 1 from picked p
      where f.bucket_id = p.bucket_id and f.name = p.name returning f.bucket_id, f.name
    )
    select n.bucket_id, jsonb_agg(n.name) as names
    from (select a.bucket_id, a.name, (row_number() over (partition by a.bucket_id order by a.name) - 1) / 100 as part from asked a) n
    group by n.bucket_id, n.part
  loop
    perform net.http_delete(
      url := v_storage.api_url || '/storage/v1/object/' || v.bucket_id,
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_storage.public_key, 'Authorization', 'Bearer ' || v_storage.public_key),
      timeout_milliseconds := 30000,
      body := jsonb_build_object('prefixes', v.names));
  end loop;

  insert into public.retention_days as d (day, notes, slips, photos, children, accounts, failed)
  values (v_today, v_total.notes, v_total.slips, v_total.photos, v_total.children, v_total.accounts, v_total.failed)
  on conflict (day) do update set notes = d.notes + excluded.notes, slips = d.slips + excluded.slips, photos = d.photos + excluded.photos,
    children = d.children + excluded.children, accounts = d.accounts + excluded.accounts, failed = d.failed + excluded.failed;
  return to_jsonb(v_total) - 'day';
end;
$$;

-- Nobody from the app calls any of this, except the one question the Storage policies ask.
revoke all on function public.retention_slips_due(), public.retention_keeps(uuid), public.retention_file_due(text, text),
  public.retention_preview(), public.retention_tell(uuid, date, boolean), public.retention_mark_children(), public.retention_list_photos(uuid), public.retention_erase_child(uuid), public.run_data_retention() from public, anon, authenticated, service_role;
grant execute on function public.retention_file_due(text, text) to anon;

commit;
