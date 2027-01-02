// Sandbox only for SQL139, never Staging or Production. It makes an empty local database d139 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own guardian, notes and deletion functions, plays the clock forward by moving the
// dates, plays the Storage API as the visitor's key, tries two runs at once and a hundred times the rows, then rolls back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/139-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd139') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = error;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const refusal = sql => { try { load(sql); return 'applied' } catch (error) { return String(error.stderr).split('\n').find(line => line.includes('ERROR:'))?.split('ERROR:')[1].trim() } }
const q = sql => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd139', '-c', sql], (error, out, err) => done(error ? err.split('\n').find(line => line.includes('ERROR:')).split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

load('drop database if exists d139', 'postgres'); load('create database d139', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
// Supabase's Storage, as its API sees it, and pg_net and pg_cron as tables that remember what was asked.
load(`create schema storage; create schema net; create schema cron;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, created_at timestamptz default now());
create unique index on storage.objects (bucket_id, name);
create function storage.allow_any_operation(text[]) returns boolean language sql stable as $$ select replace(current_setting('storage.operation', true), 'storage.', '') = any($1) $$;
create function storage.protect_delete() returns trigger language plpgsql as $$ begin
  if coalesce(current_setting('storage.allow_delete_query', true), 'false') <> 'true' then raise exception 'Direct deletion from storage tables is not allowed'; end if; return null; end $$;
create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
alter table storage.objects enable row level security;
grant usage on schema storage, public, auth to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
create table net.asked (id bigserial primary key, url text, headers jsonb, body jsonb);
create function net.http_delete(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000, body jsonb default null) returns bigint
  language sql as $$ insert into net.asked (url, headers, body) values ($1, $3, $5) returning id $$;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create table cron.job_run_details (jobid bigint, end_time timestamptz);
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values ($1, $2, $3) on conflict (jobname) do update set schedule = $2 returning jobid $$;
create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;
alter table auth.users add column instance_id uuid default '00000000-0000-0000-0000-000000000000';
alter table profiles add foreign key (id) references auth.users(id) on delete cascade, add column full_name text, add column email text, add column phone text, add column province text, add column team text, add column position text,
  add column onboarding_persona text, add column onboarding_sport text, add column onboarding_goal text, add column updated_at timestamptz;
alter table athlete_profiles add column birth_date date, add column guardian_consent_at timestamptz, add column profile_image_url text, add primary key (user_id), add foreign key (user_id) references auth.users(id) on delete cascade;
alter table tournaments add column start_date date, add column end_date date;
alter table notifications add foreign key (user_id) references auth.users(id) on delete cascade;
alter table notifications add constraint notifications_notification_type_check check (notification_type in ('guardian_link', 'account_notice'));
create table payments (id uuid primary key default gen_random_uuid(), user_id uuid references profiles(id), tournament_id uuid references tournaments(id), slip_url text, status text);
create index payments_slip_url_idx on payments (slip_url); create index on payments (user_id); create index on teams (created_by); create index on tournaments (organizer_id);
create table account_deletion_requests (id bigserial primary key, user_id uuid unique references auth.users(id) on delete cascade, email text, requested_at timestamptz, completed_at timestamptz, completed_by uuid);
create table athlete_highlights (athlete_id uuid references athlete_profiles(user_id) on delete cascade, media_path text);
create table data_provenance (id uuid, subject_type text, subject_id uuid, verification_method text);
create table verification_events (subject_type text, subject_id uuid, provenance_id uuid);
create table coach_verified_fields (athlete_id uuid); create table coach_attestations (athlete_id uuid, coach_id uuid); create index on coach_attestations (coach_id); create index on coach_attestations (athlete_id);
create table run_logs (user_id uuid); create table run_goals (user_id uuid);
create table team_staff (user_id uuid); create table venue_profiles (owner_id uuid); create table sponsor_profiles (owner_id uuid);
create table coach_skill_assessments (coach_id uuid); create table organizations (owner_id uuid); create table venue_booking_requests (requester_id uuid); create table match_plans (created_by uuid);
create index on organizations (owner_id); create index on venue_booking_requests (requester_id); create index on match_plans (created_by);
create table match_result_submissions (requested_by uuid);
-- A record that refuses to let go of its account.
create table holds (user_id uuid references auth.users(id));
${read('sql/21-guardian-links-v1.sql').match(/create table if not exists public\.guardian_links[\s\S]*?\n\);/)[0]}
create unique index if not exists guardian_links_both_idx on guardian_links (guardian_id, athlete_id);
create index guardian_links_athlete_status_idx on guardian_links (athlete_id, status, requested_at desc);
${read('sql/73-coach-notes-v1.sql').match(/create table if not exists public\.coach_athlete_notes[\s\S]*?\n\);/)[0]}
create index coach_athlete_notes_expires_idx on coach_athlete_notes (expires_at);
${functionOf('sql/63-training-v1.sql', 'training_today')}
${functionOf('sql/21-guardian-links-v1.sql', 'respond_guardian_link')}
${functionOf('sql/108-running-log-v1.sql', 'delete_my_athlete_data')}`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [MUM, COACH, KID, LINKED, ASKED, TWELVE, ORGANIZER, PARENT, STUCK, NO_DATE, FIXED, OWNER, BRUSHED] = [1, 2, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(id)
const age = (years, days = 0) => `training_today() - interval '${years} years' + interval '${days} days'`
load(`insert into auth.users (id, email) select who, left(who::text, 8) || '@example.com' from unnest('{${[MUM, COACH, KID, LINKED, ASKED, TWELVE, ORGANIZER, PARENT, STUCK, NO_DATE, FIXED, OWNER, BRUSHED]}}'::uuid[]) who;
insert into profiles (id, role, full_name) select id, case when id = '${ORGANIZER}' then 'organizer' else 'user' end, 'a name' from auth.users;
insert into athlete_profiles (user_id, display_name, birth_date, is_public) values ('${KID}', 'kid', ${age(9)}, false), ('${LINKED}', 'linked', ${age(9)}, false), ('${ASKED}', 'asked', ${age(11, 1)}, false),
  ('${TWELVE}', 'eleven today', ${age(11)}, false), ('${ORGANIZER}', 'wrong date', ${age(1)}, false), ('${PARENT}', 'parent', ${age(8)}, false), ('${STUCK}', 'stuck', ${age(8)}, false), ('${NO_DATE}', 'no date', null, false), ('${FIXED}', 'fixed', ${age(5)}, false), ('${OWNER}', 'academy', ${age(1)}, false), ('${BRUSHED}', 'asked another', ${age(10)}, false);
insert into organizations values ('${OWNER}');
insert into guardian_links (guardian_id, athlete_id, status, consent_at, responded_at) values ('${MUM}', '${LINKED}', 'accepted', now(), now()), ('${MUM}', '${ASKED}', 'pending', now(), null), ('${PARENT}', '${LINKED}', 'revoked', now(), now()), ('${BRUSHED}', '${LINKED}', 'declined', now(), now());
insert into player_ranks (player_id, player_name) values ('${KID}', 'kid');
insert into athlete_highlights values ('${KID}', '${KID}/clip.mp4');
insert into storage.objects (bucket_id, name) values ('athlete-avatars', '${KID}/a.webp'), ('athlete-highlights', '${KID}/clip.mp4'), ('athlete-avatars', '${LINKED}/a.webp'), ('athlete-avatars', '${TWELVE}/a.webp');
insert into tournaments (id, organizer_id, name, start_date, end_date) values
  ('${id(101)}', '${ORGANIZER}', 'a year ago today', training_today() - interval '370 days', training_today() - interval '1 year'),
  ('${id(102)}', '${ORGANIZER}', 'a day short', null, training_today() - interval '1 year' + interval '1 day'),
  ('${id(103)}', '${ORGANIZER}', 'one day, long ago', training_today() - interval '2 years', null), ('${id(104)}', '${ORGANIZER}', 'no dates', null, null);
insert into teams (id, tournament_id, name, created_by) values ('${id(201)}', '${id(101)}', 'team', '${COACH}');
insert into payments (user_id, tournament_id, slip_url, status) values ('${COACH}', '${id(101)}', 'due.jpg', 'confirmed'), ('${COACH}', '${id(102)}', 'short.jpg', 'confirmed'), ('${COACH}', '${id(103)}', 'sent-late.jpg', 'confirmed'), ('${COACH}', '${id(104)}', 'no-dates.jpg', 'confirmed');
insert into storage.objects (bucket_id, name, created_at) values ('slips', 'due.jpg', now() - interval '2 years'), ('slips', 'short.jpg', now() - interval '2 years'), ('slips', 'sent-late.jpg', now() - interval '3 months'), ('slips', 'no-dates.jpg', now() - interval '2 years'),
  ('slips', 'nobody.jpg', now() - interval '2 years'), ('slips', 'nobody-new.jpg', now() - interval '2 days');
insert into coach_athlete_notes (id, team_id, athlete_id, coach_id, category, body, expires_at) values
  ('${id(301)}', '${id(201)}', '${LINKED}', '${COACH}', 'goal', 'over', now() - interval '1 minute'), ('${id(302)}', '${id(201)}', '${LINKED}', '${COACH}', 'goal', 'kept', now() + interval '1 day')`)

const main = read('sql/139-data-retention-v1.sql')
const pre = load(`\\x\n${read('sql/139-data-retention-precheck.sql')}`.replace(/exists \(select 1 from pg_available_extensions where name = '\w+'\)/g, 'true'))
console.log(pre)
check('the precheck is ready', ['needs_ok|t', 'storage_ok|t', 'slip_index|t', 'already_there|f', 'notes_due|1', 'slip_files|6', 'full_url_slips|0', 'under_11|9'].filter(line => !pre.split('\n').includes(line)).join(), '')
load(main); load(main)
const post = load(`\\x\n${read('sql/139-data-retention-postcheck.sql')}`)
console.log(post)
check('the postcheck', ['functions|9', 'definers|t', 'app_can_call|f', 'storage_question|t', 'tables_closed|5', 'policies|2', 'scheduled|f'].filter(line => !post.split('\n').includes(line)).join(), '')
check('the fingerprint is the one in the file', read('sql/139-data-retention-postcheck.sql').includes(`fingerprint ${post.match(/fingerprint\|(\w+)/)[1]}`), true)
const preview = async () => JSON.parse(await q('select retention_preview()'))
const run = async () => q('select run_data_retention()')
const first = await preview()
check('the preview tells, and touches nothing', JSON.stringify([first.notes_due, first.slips_due, first.children_waiting, first.children_kept, first.children_due]), '[1,3,5,3,0]')

check('without knowing where the files are, a run stops before it deletes', `${(await run()).split(':')[0]} ${await q('select count(1) from coach_athlete_notes')}`, 'RETENTION_STORAGE_MISSING 2')
const schedule = read('sql/139-data-retention-schedule.sql').replace(/^create extension.*$/gm, '')
check('nor can the clock be started', refusal(schedule).startsWith('SQL139: say where'), true)
check('only this kind of address', (await q(`insert into retention_storage values (true, 'http://evil.example', 'k')`)).includes('api_url_check'), true)
load(`insert into retention_storage (api_url, public_key) values ('https://ref.supabase.co', 'pk')`)
await q(`insert into payments (slip_url) values ('https://old.example/slip.jpg')`)
check('a slip kept as a whole address stops the start', refusal(schedule).startsWith('SQL139: a slip kept'), true)
await q(`delete from payments where slip_url like 'http%'`)
load(schedule); load(schedule)
check('the clock, once', await q(`select string_agg(jobname || ' ' || schedule, ', ' order by jobname) from cron.job`), 'data-retention */10 19-21 * * *, data-retention-log 40 20 * * *')

// The Storage API: what it does with a request that carries the visitor's key.
const storage = async (bucket, names, operation = 'storage.object.delete_many', role = 'anon') => q(`set storage.operation = '${operation}'; set storage.allow_delete_query = 'true'; set role ${role};
  with d as (delete from storage.objects where bucket_id = '${bucket}' and name in ('${names.join("','")}') returning name) select coalesce(string_agg(name, ' ' order by name), 'none') from d`)
const answer = async () => { for (const line of (await q(`select url || '|' || (body ->> 'prefixes') from net.asked order by id`)).split('\n').filter(Boolean)) await storage(line.split('|')[0].split('/').pop(), JSON.parse(line.split('|')[1])); await q('truncate net.asked') }
const later = () => q(`update retention_files set asked_at = asked_at - interval '10 minutes'`)

check('before anything is due, the public key deletes nothing', await storage('slips', ['due.jpg', 'short.jpg']), 'none')
check('the first run', await run(), '{"notes": 1, "slips": 0, "failed": 0, "photos": 0, "accounts": 0, "children": 0}')
check('the note that ran out is gone, the other stays', await q('select body from coach_athlete_notes'), 'kept')
check('three slips asked for, in one request', await q(`select count(1) || ' ' || max(url) || ' ' || max(body ->> 'prefixes') || ' ' || max(headers ->> 'apikey') from net.asked`), '1 https://ref.supabase.co/storage/v1/object/slips ["due.jpg", "no-dates.jpg", "nobody.jpg"] pk')
check('the key may not read or list them', await q(`set storage.operation = 'storage.object.list'; set role anon; select count(1) from storage.objects`), '0')
check('nor delete in another way, nor another file', `${await storage('slips', ['due.jpg'], 'storage.object.delete')} ${await storage('slips', ['short.jpg', 'sent-late.jpg', 'nobody-new.jpg'])} ${await storage('athlete-avatars', [`${LINKED}/a.webp`])}`, 'none none none')
check('a signed-in person gets nothing from it', await storage('slips', ['due.jpg'], undefined, 'authenticated'), 'none')
await answer(); await later()
check('the next run sees them gone, and forgets their names', `${await run()} ${await q('select count(1) from retention_files')}`, '{"notes": 0, "slips": 3, "failed": 0, "photos": 0, "accounts": 0, "children": 0} 0')
check('the files that stay', await q(`select string_agg(name, ' ' order by name) from storage.objects where bucket_id = 'slips'`), 'nobody-new.jpg sent-late.jpg short.jpg')
check('every payment stays as it was', await q(`select count(1) || ' ' || count(slip_url) from payments where status = 'confirmed'`), '4 4')

await q(`insert into storage.objects (bucket_id, name, created_at) values ('slips', 'moved.jpg', now() - interval '2 years'); insert into payments (tournament_id, slip_url, status) values ('${id(101)}', 'moved.jpg', 'confirmed')`); await run()
await q(`update tournaments set end_date = training_today() where id = '${id(101)}'`); await run()
check('a competition that was moved takes its slip off the list', `${await q('select count(1) from retention_files')} ${await storage('slips', ['moved.jpg'])}`, '0 none')
await q(`truncate net.asked; delete from payments where slip_url = 'moved.jpg'; update tournaments set end_date = training_today() - interval '1 year' where id = '${id(101)}'; set storage.allow_delete_query = 'true'; delete from storage.objects where name = 'moved.jpg'`)

// The children.
const waiting = () => q(`select coalesce(string_agg(left(user_id::text, 8)::int::text, ' ' order by user_id), 'none') from retention_waits where erased_at is null`)
check('the clock runs for under 11 without a guardian, and for nobody else', await waiting(), '11 13 17 19 21')
check('the bell told them once, and asked the three with other work to look at the date', await q(`select count(1) || ' ' || count(distinct user_id) || ' ' || count(1) filter (where title = 'ตรวจวันเกิดในโปรไฟล์ของคุณ') from notifications`), '8 8 3')
console.log(await q(`select title || ' | ' || body || ' | ' || href from notifications limit 1`))
await q(`update athlete_profiles set birth_date = ${age(15)} where user_id in ('${FIXED}', '${BRUSHED}')`); await run()
check('a corrected birth date stops the clock', await waiting(), '11 13 17')
const pass = days => q(`update retention_waits set since = since - ${days}, warned_on = warned_on - ${days}`)
await pass(22); await run()
check('22 days: nothing new', await q('select count(1) from notifications'), '8')
await pass(1); await run(); await run()
check('7 days before: told again, once, and the guardian whose request waits', await q(`select count(1) || ' ' || (select string_agg(title || ' ' || href, '') from notifications where user_id = '${MUM}') from notifications`), '12 ลูกยังไม่ได้กดยอมรับคำขอของคุณ /guardian')
console.log(await q(`select body from notifications where user_id = '${MUM}'`))
await pass(6); await run()
check('a day short: everybody is still here', `${await waiting()} ${(await preview()).children_due}`, '11 13 17 0')
await pass(1)
const accept = child => `set request.jwt.claim.sub = '${child}'; select respond_guardian_link((select id from guardian_links where athlete_id = '${child}' and guardian_id = '${MUM}'), 'accepted')`
await q(accept(ASKED))
await q(`insert into holds values ('${STUCK}')`)
check('the day itself: one erased, one that something holds on to is left whole, a guardian in time', await run(), '{"notes": 0, "slips": 0, "failed": 1, "photos": 0, "accounts": 0, "children": 1}')
check('the data is gone, and the ranking keeps no name', `${await q(`select string_agg(left(user_id::text, 8)::int::text, ' ' order by user_id) from athlete_profiles`)} | ${await q('select player_name || coalesce(player_id::text, \'\') from player_ranks')}`, '12 13 14 15 16 17 18 19 20 21 | ATHLETE REMOVED')
check('the account waits for its photos', `${await q(`select count(1) from auth.users where id = '${KID}'`)} ${await q(`select string_agg(url || (body ->> 'prefixes'), ' ' order by url) from net.asked`)}`, `1 https://ref.supabase.co/storage/v1/object/athlete-avatars["${KID}/a.webp"] https://ref.supabase.co/storage/v1/object/athlete-highlights["${KID}/clip.mp4"]`)
await run()
check('a second run in the same minutes asks nothing twice', await q('select count(1) from net.asked'), '2')
await later(); await run()
check('no answer: asked again', await q('select count(1) from net.asked'), '4')
// Still signed in, they add a photo after the list was made.
await q(`insert into storage.objects (bucket_id, name) values ('athlete-avatars', '${KID}/later.webp')`)
await answer(); await later(); await run()
check('a photo added in between keeps the account until it is gone too', `${await q(`select count(1) from auth.users where id = '${KID}'`)} ${await q('select name from retention_files')}`, `1 ${KID}/later.webp`)
await answer(); await later(); await run()
check('then the account goes, and its requests and notices with it', `${await q(`select count(1) from auth.users where id = '${KID}'`)} ${await q(`select count(1) from notifications where user_id = '${KID}'`)} ${await q(`select count(1) from profiles where id = '${KID}'`)}`, '0 0 0')
await run()
check('the one that is held is tried again, and counted', `${(await preview()).children_stuck} ${await q(`select count(1) from profiles where id = '${STUCK}' and full_name = 'a name'`)}`, '1 1')
// Let go, it is erased; then something new holds on to the account before it is removed.
await q(`delete from holds; insert into storage.objects (bucket_id, name) values ('athlete-avatars', '${STUCK}/a.webp')`); await run()
await q(`insert into holds values ('${STUCK}')`); await answer(); await later(); await run(); await run(); await run()
check('an account that cannot go is tried again, and is in the admin\'s list', `${await q(`select tries from retention_waits where user_id = '${STUCK}'`)} ${await q(`select count(1) from account_deletion_requests where user_id = '${STUCK}' and completed_at is null`)}`, '3 1')
await q(`insert into athlete_profiles (user_id, display_name, birth_date, is_public) values ('${STUCK}', 'back', ${age(8)}, false)`); await run()
check('back with a new profile: a clock of its own', await q(`select since = training_today() and erased_at is null and warned_on is null from retention_waits where user_id = '${STUCK}'`), 't')
await q(`update athlete_profiles set birth_date = ${age(14)} where user_id = '${STUCK}'`); await run()
check('everybody else is untouched', `${await q(`select string_agg(left(id::text, 8)::int::text, ' ' order by id) from auth.users`)} | ${await q(`select string_agg(name, ' ' order by name) from storage.objects where bucket_id <> 'slips'`)}`, `1 2 12 13 14 15 16 17 18 19 20 21 | ${LINKED}/a.webp ${TWELVE}/a.webp`)
console.log(await q('select retention_days from retention_days'))
check('the totals of the day name nobody', await q('select notes, slips, photos, children, accounts from retention_days'), '1|3|4|2|1')

// Paused for months: nobody is deleted without the seven days.
await q(`update guardian_links set status = 'revoked' where athlete_id = '${ASKED}'`); await run()
await pass(200); await run()
check('a clock that stood still warns first', `${await waiting()} ${await q(`select warned_on = training_today() from retention_waits where user_id = '${ASKED}'`)}`, '13 t')
// A guardian confirms while the run has the child in hand.
await pass(7)
await q(`update guardian_links set status = 'pending', responded_at = null where athlete_id = '${ASKED}'`)
const slow = q(`begin; update guardian_links set requested_at = now() where athlete_id = '${ASKED}'; select pg_sleep(2); ${accept(ASKED)}; commit`)
await new Promise(done => setTimeout(done, 700))
await run(); console.log('the answer:', await slow)
check('a guardian who confirms at that very moment wins', `${await q(`select count(1) from athlete_profiles where user_id = '${ASKED}'`)}`, '1')
await run(); check('and the clock stops', await waiting(), 'none')

// A hundred times the rows.
load(`set session_replication_role = replica;
insert into auth.users (id) select ('a' || lpad(n::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid from generate_series(1, 200000) n;
insert into profiles (id, role) select id, 'user' from auth.users where id::text like 'a%';
insert into athlete_profiles (user_id, display_name, birth_date, is_public) select id, 'x', training_today() - (interval '1 day' * (2500 + right(left(id::text, 8), 6)::int % 4500)), false from auth.users where id::text like 'a%';
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select gen_random_uuid(), user_id, 'accepted', now() from athlete_profiles p where user_id::text like 'a%' and right(left(user_id::text, 8), 1) <> '0' and birth_date > training_today() - interval '11 years';
insert into storage.objects (bucket_id, name, created_at) select 'slips', 'many' || n, now() - interval '13 months' from generate_series(1, 100000) n;
insert into payments (tournament_id, slip_url, status) select case when n % 20 = 0 then '${id(101)}' else '${id(102)}' end::uuid, 'many' || n, 'confirmed' from generate_series(1, 100000) n;
insert into coach_athlete_notes (id, team_id, athlete_id, coach_id, category, body, expires_at) select gen_random_uuid(), '${id(201)}', '${LINKED}', '${COACH}', 'goal', 'x', now() - interval '1 day' from generate_series(1, 20000);
set session_replication_role = origin; analyze;`)
await q('truncate net.asked')
const started = Date.now()
const two = await Promise.all([run(), run()])
console.log(two.join(' '), `${Date.now() - started} ms for 200,000 profiles, 100,000 slips and 20,000 old notes`)
check('two at once: one works, one leaves', two.filter(text => text === '{"busy": true}').length, 1)
check('a run takes its share: 5,000 notes, 1,000 files in ten requests', `${await q('select count(1) from coach_athlete_notes')} ${await q('select count(1) from retention_files')} ${await q(`select count(1) || ' ' || max(jsonb_array_length(body -> 'prefixes')) from net.asked`)}`, '15001 1000 10 100')
const again = Date.now(); await run(); console.log(`${Date.now() - again} ms for the next`)
await pass(23); await run(); await pass(7)
const many = Date.now(); const erased = JSON.parse(await run()); console.log(`${Date.now() - many} ms with fifty children erased`)
check('fifty children a run, and their accounts', `${erased.children} ${erased.accounts} ${erased.failed}`, '50 50 0')

check('the rollback waits while files do', refusal(read('sql/139-data-retention-down.sql')), 'SQL139 down: files still wait to be deleted')
await q('delete from retention_files'); await q(`insert into retention_waits (user_id, since, erased_at) values ('${TWELVE}', training_today(), now())`)
check('and while an erased child still has an account', refusal(read('sql/139-data-retention-down.sql')), 'SQL139 down: accounts still wait to be removed')
await q('delete from retention_waits')
load(read('sql/139-data-retention-down.sql')); load(read('sql/139-data-retention-down.sql'))
check('the rollback leaves nothing, and stops the clock', await q(`select (select count(1) from pg_class where relname like 'retention%') || ' ' || (select count(1) from pg_proc where proname like '%retention%') || ' ' || (select count(1) from pg_policies where policyname like 'retention%') || ' ' || (select count(1) from cron.job)`), '0 0 0 0')
load(main); check('and it can be applied again', (await preview()).files_left, 0)
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
