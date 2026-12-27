-- 129-training-reminders-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL21 (guardian_links), SQL63 (training) and account_deletion_requests.
-- Precheck: sql/129-training-reminders-precheck.sql. Postcheck: sql/129-training-reminders-postcheck.sql.
-- Rollback: sql/129-training-reminders-down.sql. This file sends nothing: sql/129-training-reminders-schedule.sql,
-- run after it, turns on the clock (Supabase Cron, pg_net) and makes the sending key.
--
-- Why (owner, 27 Dec 2026, "ทำแจ้งเตือนวันซ้อมแบบปรับ 3 จุดเลยครับ"; ADR-017 decision 21, T71): a phone reminds its
-- owner on a training day that has no session yet, once, at the time they chose (17:00 unless changed).
--   Who: from 11 the athlete turns it on for themselves. Under 11 only an accepted guardian can, on their own phone.
--   When: 07:00 to 20:00 Thailand time. A reminder more than two hours late is not sent.
--   A child who turns 11 may turn on their own; the guardian's goes on until the guardian turns it off.
--   Enough: after three reminders in a row with no training it pauses, and the app asks whether to go on.
--   What is sent: nothing but a knock. The words live on the phone (public/push-sw.js), so neither the push
--   service (Google, Apple, Mozilla, Microsoft) nor our own request carries a name, an age or a programme.
-- How: once a minute send_training_reminders() decides on each reminder that has come due, once a day (one turned off and
-- on again is a new one), and hands the devices to the app's /api/push in batches. The answer, read on the next run, removes dead devices.
-- Safe to run twice.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.guardian_links') is null or to_regclass('public.training_checkins') is null
     or to_regprocedure('public.training_today()') is null or to_regclass('public.account_deletion_requests') is null then
    raise exception 'SQL129 needs SQL21, SQL63 and account_deletion_requests';
  end if;
end;
$$;

-- One person's reminder for one athlete: themselves, or their child.
create table if not exists public.training_reminders (
  user_id uuid not null references public.profiles(id) on delete cascade,
  athlete_id uuid not null references public.athlete_profiles(user_id) on delete cascade,
  send_at time not null default '17:00' check (send_at between '07:00' and '19:30' and extract(epoch from send_at)::integer % 1800 = 0),
  -- Reminders in a row that no training followed; at three it pauses.
  unanswered smallint not null default 0,
  paused_at timestamptz,
  -- The last day it was decided on, sent or not, and the last day it was sent.
  looked_on date,
  last_sent_on date,
  created_at timestamptz not null default now(),
  primary key (user_id, athlete_id)
);
create index if not exists training_reminders_due_idx on public.training_reminders (send_at) where paused_at is null;
create index if not exists training_reminders_athlete_idx on public.training_reminders (athlete_id);

-- A phone or browser that said yes. Only the push services' own addresses, because our server posts to them.
create table if not exists public.push_devices (
  endpoint text primary key check (
    length(endpoint) <= 1024
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[!-~]+$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id, created_at desc);

-- The site that sends, its public key and the day's signed passes for the push services. The private key is in Vault.
create table if not exists public.push_sender (
  id boolean primary key default true check (id),
  site_url text not null check (site_url ~ '^https://[a-z0-9.-]+$'),
  public_key text,
  passes jsonb,
  passes_at timestamptz
);
-- Batches waiting for their answer.
create table if not exists public.push_requests (
  request_id bigint primary key,
  endpoints text[] not null,
  created_at timestamptz not null default now()
);
-- Totals a day, kept 90 days: whether it works, and nothing about whom.
create table if not exists public.push_days (
  day date primary key,
  sent integer not null default 0,
  gone integer not null default 0,
  failed integer not null default 0
);

-- No page reads or writes these tables: only the functions below.
alter table public.training_reminders enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_sender enable row level security;
alter table public.push_requests enable row level security;
alter table public.push_days enable row level security;
revoke all on public.training_reminders, public.push_devices, public.push_sender, public.push_requests, public.push_days from public, anon, authenticated;

-- What the caller is to this athlete's reminder: 'self', 'guardian', 'guardian_first' (a child under 11 on their own
-- account) or 'none'. A guardian who turned it on keeps it after the eleventh birthday, to turn it off.
create or replace function public.training_reminder_role(p_athlete_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_born date;
  v_alone boolean;
begin
  if v_me is null or p_athlete_id is null then return 'none'; end if;
  select a.birth_date into v_born from public.athlete_profiles a where a.user_id = p_athlete_id;
  if v_born is null then return 'none'; end if;
  v_alone := v_born <= (public.training_today() - interval '11 years')::date;
  if p_athlete_id = v_me then return case when v_alone then 'self' else 'guardian_first' end; end if;
  if exists (select 1 from public.guardian_links g where g.athlete_id = p_athlete_id and g.guardian_id = v_me
             and g.status = 'accepted' and g.consent_at is not null)
     and (not v_alone or exists (select 1 from public.training_reminders r where r.user_id = v_me and r.athlete_id = p_athlete_id)) then
    return 'guardian';
  end if;
  return 'none';
end;
$$;

-- What the app shows. `key` is null until the sender is ready: the app then offers nothing.
create or replace function public.my_training_reminder(p_athlete_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'role', public.training_reminder_role(p_athlete_id),
    'key', (select s.public_key from public.push_sender s),
    'at', (select to_char(r.send_at, 'HH24:MI') from public.training_reminders r where r.user_id = auth.uid() and r.athlete_id = p_athlete_id),
    -- A child under 11 is not told to ask for what the guardian has already turned on.
    'guarded', p_athlete_id = auth.uid() and exists (select 1 from public.training_reminders r where r.athlete_id = p_athlete_id and r.user_id <> p_athlete_id),
    -- When it was turned on: a phone given to an earlier one is given again (lib/training/reminder.ts).
    'since', (select r.created_at from public.training_reminders r where r.user_id = auth.uid() and r.athlete_id = p_athlete_id),
    'paused', coalesce((select r.paused_at is not null from public.training_reminders r where r.user_id = auth.uid() and r.athlete_id = p_athlete_id), false))
$$;

-- Turns it on, changes the time, or goes on after a pause; the same call twice changes nothing more. A phone used by
-- two people reminds the one who turned it on last.
create or replace function public.save_training_reminder(p_athlete_id uuid, p_at time, p_endpoint text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_today date := public.training_today();
  v_late boolean := (now() at time zone 'Asia/Bangkok')::time >= p_at;
begin
  if public.training_reminder_role(p_athlete_id) not in ('self', 'guardian') then
    raise exception 'REMINDER_NOT_ALLOWED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reminder:' || v_me::text, 0));
  -- Chosen after today's time has passed, or already sent today: the first one comes the next training day.
  insert into public.training_reminders as r (user_id, athlete_id, send_at, looked_on)
  values (v_me, p_athlete_id, p_at, case when v_late then v_today end)
  on conflict (user_id, athlete_id) do update
    set send_at = excluded.send_at, paused_at = null,
        unanswered = case when r.paused_at is null then r.unanswered else 0 end,
        last_sent_on = case when r.paused_at is null then r.last_sent_on end,
        looked_on = case when v_late or r.last_sent_on = v_today then v_today end;
  if p_endpoint is not null then
    insert into public.push_devices (endpoint, user_id) values (p_endpoint, v_me)
    on conflict (endpoint) do update set user_id = excluded.user_id, created_at = now();
    -- Ten devices are plenty: the oldest give way.
    delete from public.push_devices d where d.user_id = v_me
      and d.endpoint not in (select k.endpoint from public.push_devices k where k.user_id = v_me order by k.created_at desc, k.endpoint limit 10);
  end if;
  return public.my_training_reminder(p_athlete_id);
end;
$$;

create or replace function public.stop_training_reminder(p_athlete_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode = '42501'; end if;
  delete from public.training_reminders r where r.user_id = auth.uid() and r.athlete_id = p_athlete_id;
  return public.my_training_reminder(p_athlete_id);
end;
$$;

-- The app's /api/push compares this with the key it is handed, so only this database can make it send.
create or replace function public.push_public_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select s.public_key from public.push_sender s $$;

-- The last reminder gone (turned off, or the profile erased): the phones' addresses go too.
create or replace function public.push_devices_follow_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_devices d where d.user_id = old.user_id
    and not exists (select 1 from public.training_reminders r where r.user_id = old.user_id);
  return null;
end;
$$;
drop trigger if exists push_devices_follow_reminders on public.training_reminders;
create trigger push_devices_follow_reminders after delete on public.training_reminders
for each row execute function public.push_devices_follow_reminders();

-- A birth date put right to under 11: the child's own reminder ends, and the guardian can turn on theirs.
create or replace function public.training_reminders_follow_birth_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.birth_date is null or new.birth_date > (public.training_today() - interval '11 years')::date then
    delete from public.training_reminders r where r.user_id = new.user_id and r.athlete_id = new.user_id;
  end if;
  return null;
end;
$$;
drop trigger if exists training_reminders_follow_birth_date on public.athlete_profiles;
create trigger training_reminders_follow_birth_date after update of birth_date on public.athlete_profiles
for each row execute function public.training_reminders_follow_birth_date();

-- A guardian link that ends takes the reminder with it.
create or replace function public.training_reminders_follow_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.status <> 'accepted' then
    delete from public.training_reminders r where r.user_id = old.guardian_id and r.athlete_id = old.athlete_id;
  end if;
  return null;
end;
$$;
drop trigger if exists training_reminders_follow_link on public.guardian_links;
create trigger training_reminders_follow_link after update of status or delete on public.guardian_links
for each row execute function public.training_reminders_follow_link();

-- An account closed on request but kept locked (sql/119) keeps no reminder: a guardian's row hangs on no athlete profile.
create or replace function public.training_reminders_follow_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.training_reminders r where r.user_id = new.user_id;
  return null;
end;
$$;
drop trigger if exists training_reminders_follow_deletion on public.account_deletion_requests;
create trigger training_reminders_follow_deletion after insert or update of completed_at on public.account_deletion_requests
for each row execute function public.training_reminders_follow_deletion();

-- Whether today is a planned day with nothing trained yet, by the plan of lib/training/schedule.ts: every programme runs
-- 8 weeks (tests/training-reminder.test.ts holds the content file to that), so 8 x days sessions from the start. In its
-- last week a programme whose every week is already kept is over, though a planned day is left.
create or replace function public.training_due_today(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.training_enrollments e
    cross join lateral (
      select count(*) as nth from generate_series(0, least(public.training_today() - e.start_date, 70)) n
      where (extract(isodow from e.start_date + n)::integer - 1) = any (e.weekdays)) t
    where e.athlete_id = p_athlete_id and e.status = 'active'
      and public.training_today() between e.start_date and e.start_date + 70
      and (extract(isodow from public.training_today())::integer - 1) = any (e.weekdays)
      and t.nth <= 8 * cardinality(e.weekdays)
      and (t.nth <= 7 * cardinality(e.weekdays) or exists (
        select 1 from (
          select date_trunc('week', p.d)::date as monday, count(*) as planned
          from (select e.start_date + n as d from generate_series(0, 70) n
                where (extract(isodow from e.start_date + n)::integer - 1) = any (e.weekdays)
                order by n limit 8 * cardinality(e.weekdays)) p
          group by 1) w
        where w.planned > (select count(*) from public.training_checkins c
          where c.enrollment_id = e.id and c.session_date between w.monday and w.monday + 6))))
  and not exists (
    select 1 from public.training_checkins c where c.athlete_id = p_athlete_id and c.session_date = public.training_today())
$$;

-- Whose training a tap on the reminder opens: still to do today first, then one's own.
create or replace function public.my_reminded_athlete()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.athlete_id from public.training_reminders r where r.user_id = auth.uid()
  order by public.training_due_today(r.athlete_id) desc, (r.athlete_id = r.user_id) desc, r.send_at, r.athlete_id limit 1
$$;

-- Reads the answers to the last batches: the key and passes at first, then which devices are gone or failed. A person none
-- of whose devices was reached was not reminded: that day does not count towards the pause.
create or replace function public.collect_push_answers()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_answer jsonb;
  v_gone text[];
  v_failed text[];
begin
  for v in
    select q.request_id, q.endpoints, q.created_at, a.id as answered, a.status_code, a.content
    from public.push_requests q left join net._http_response a on a.id = q.request_id
    order by q.request_id
  loop
    -- No answer in ten minutes is a failure; nothing is sent again, so nobody is reminded twice.
    continue when v.answered is null and v.created_at > now() - interval '10 minutes';
    v_gone := '{}'; v_failed := v.endpoints;
    if v.status_code = 200 then
      begin
        v_answer := v.content::jsonb;
        if v_answer ? 'passes' then
          update public.push_sender set public_key = v_answer ->> 'publicKey', passes = v_answer -> 'passes', passes_at = v.created_at;
        end if;
        select coalesce(array_agg(v.endpoints[i::integer + 1]), '{}') into v_gone
          from jsonb_array_elements_text(v_answer -> 'gone') i where v.endpoints[i::integer + 1] is not null;
        select coalesce(array_agg(v.endpoints[i::integer + 1]), '{}') into v_failed
          from jsonb_array_elements_text(v_answer -> 'failed') i where v.endpoints[i::integer + 1] is not null;
      exception when data_exception or invalid_parameter_value then
        v_gone := '{}'; v_failed := v.endpoints;
      end;
    end if;
    update public.training_reminders r set last_sent_on = null
    where r.last_sent_on = (v.created_at at time zone 'Asia/Bangkok')::date and r.user_id in (
      select d.user_id from public.push_devices d where d.endpoint = any (v.endpoints)
      group by d.user_id having bool_and(d.endpoint = any (v_gone || v_failed)));
    delete from public.push_devices d where d.endpoint = any (v_gone);
    if cardinality(v.endpoints) > 0 then
      insert into public.push_days as p (day, sent, gone, failed)
      values (public.training_today(), cardinality(v.endpoints) - cardinality(v_gone) - cardinality(v_failed), cardinality(v_gone), cardinality(v_failed))
      on conflict (day) do update set sent = p.sent + excluded.sent, gone = p.gone + excluded.gone, failed = p.failed + excluded.failed;
    elsif v.status_code is distinct from 200 then
      raise warning 'push sender did not answer: status %', v.status_code;
    end if;
    delete from public.push_requests q where q.request_id = v.request_id;
  end loop;
  delete from public.push_days p where p.day < public.training_today() - 90;
end;
$$;

-- Run once a minute. Returns how many devices it handed over. Two runs never overlap, and each reminder is decided on
-- once a day, so a run repeated, late or cut off reminds nobody twice.
create or replace function public.send_training_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.training_today();
  v_now time := (now() at time zone 'Asia/Bangkok')::time;
  v_sender public.push_sender%rowtype;
  v_key text;
  v_all text[];
  v_batch text[];
  v_from integer := 1;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('send_training_reminders', 0)) then return 0; end if;
  perform public.collect_push_answers();
  select * into v_sender from public.push_sender;
  if not found then return 0; end if;
  select k.decrypted_secret into v_key from vault.decrypted_secrets k where k.name = 'training_push_key';
  if v_key is null then return 0; end if;

  -- The passes last 23 hours. New ones are asked for after ten, one request at a time (Apple: at most hourly).
  if (v_sender.passes_at is null or v_sender.passes_at < now() - interval '10 hours')
     and not exists (select 1 from public.push_requests q where cardinality(q.endpoints) = 0) then
    insert into public.push_requests (request_id, endpoints)
    values (net.http_post(url := v_sender.site_url || '/api/push', body := jsonb_build_object('key', v_key, 'endpoints', '[]'::jsonb), timeout_milliseconds := 20000), '{}');
  end if;
  if v_sender.public_key is null or v_sender.passes_at < now() - interval '22 hours' then return 0; end if;
  if v_now < '07:00' or v_now >= '20:00' then return 0; end if;

  with picked as (
    select r.user_id, r.athlete_id, r.last_sent_on, r.unanswered
    from public.training_reminders r
    where r.paused_at is null and r.send_at <= v_now and r.send_at > v_now - interval '2 hours'
      and r.looked_on is distinct from v_today
    order by r.send_at limit 10000
    for update skip locked
  ), judged as (
    select p.user_id, p.athlete_id,
      public.training_due_today(p.athlete_id)
        and exists (select 1 from public.push_devices d where d.user_id = p.user_id)
        and not exists (select 1 from auth.users u where u.id = p.user_id and u.banned_until > now())
        and (p.user_id = p.athlete_id or exists (
          select 1 from public.guardian_links g where g.athlete_id = p.athlete_id and g.guardian_id = p.user_id
            and g.status = 'accepted' and g.consent_at is not null)) as wanted,
      case when p.last_sent_on is null or exists (
          select 1 from public.training_checkins c where c.athlete_id = p.athlete_id and c.session_date >= p.last_sent_on)
        then 0 else p.unanswered + 1 end as unanswered
    from picked p
  ), decided as (
    update public.training_reminders r
    set looked_on = v_today,
        unanswered = case when j.wanted then j.unanswered else r.unanswered end,
        paused_at = case when j.wanted and j.unanswered >= 3 then now() end,
        last_sent_on = case when j.wanted and j.unanswered < 3 then v_today else r.last_sent_on end
    from judged j where r.user_id = j.user_id and r.athlete_id = j.athlete_id
    returning r.user_id, j.wanted and j.unanswered < 3 as sending
  )
  select array_agg(distinct d.endpoint) into v_all
  from decided x join public.push_devices d on d.user_id = x.user_id where x.sending;

  while v_from <= coalesce(cardinality(v_all), 0) loop
    v_batch := v_all[v_from : v_from + 499];
    insert into public.push_requests (request_id, endpoints)
    values (net.http_post(url := v_sender.site_url || '/api/push',
      body := jsonb_build_object('key', v_key, 'passes', v_sender.passes, 'endpoints', to_jsonb(v_batch)), timeout_milliseconds := 60000), v_batch);
    v_from := v_from + 500;
  end loop;
  return coalesce(cardinality(v_all), 0);
end;
$$;

revoke all on function public.training_reminder_role(uuid) from public, anon, authenticated;
revoke all on function public.training_due_today(uuid) from public, anon, authenticated;
revoke all on function public.collect_push_answers() from public, anon, authenticated;
revoke all on function public.send_training_reminders() from public, anon, authenticated;
revoke all on function public.push_devices_follow_reminders() from public, anon, authenticated;
revoke all on function public.training_reminders_follow_deletion() from public, anon, authenticated;
revoke all on function public.training_reminders_follow_birth_date() from public, anon, authenticated;
revoke all on function public.training_reminders_follow_link() from public, anon, authenticated;
revoke all on function public.my_training_reminder(uuid) from public, anon;
revoke all on function public.my_reminded_athlete() from public, anon;
revoke all on function public.save_training_reminder(uuid, time, text) from public, anon;
revoke all on function public.stop_training_reminder(uuid) from public, anon;
revoke all on function public.push_public_key() from public;
grant execute on function public.my_training_reminder(uuid) to authenticated;
grant execute on function public.save_training_reminder(uuid, time, text) to authenticated;
grant execute on function public.stop_training_reminder(uuid) to authenticated;
grant execute on function public.my_reminded_athlete() to authenticated;
grant execute on function public.push_public_key() to anon, authenticated;

commit;
