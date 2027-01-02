// Sandbox only for SQL140, never Staging or Production. It makes an empty local database d140 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own team, staff and session functions, and lets coaches make and cancel sessions:
// who is told, once, in which words; two coaches at once; and a team a hundred times the usual size. Then it rolls back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/140-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd140') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = error;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const refusal = sql => { try { load(sql); return 'applied' } catch (error) { return String(error.stderr).split('\n').find(line => line.includes('ERROR:'))?.split('ERROR:')[1].trim() } }
// One session: `user` is who is signed in, as the API connects.
const q = (sql, user) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd140', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; set role authenticated; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n').find(line => line.includes('ERROR:')).split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
const tableOf = (file, name) => read(file).match(new RegExp(`create table if not exists public\\.${name} \\([\\s\\S]*?\\n\\);`))[0]
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

const EVENTS = 'sql/70-team-events-v1.sql', STAFF = 'sql/75-team-staff-v1.sql'
load('drop database if exists d140', 'postgres'); load('create database d140', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(`drop function create_notification(uuid,text,text,text,text,text); drop table notifications;
${tableOf('sql/17-notifications-v1.sql', 'notifications').replace(/ check \(notification_type in [^\n]*\)\)/, '')}
alter table notifications add constraint notifications_notification_type_check check (notification_type in ('match_result', 'badge_earned', 'team_status',
  'team_invite', 'guardian_link', 'venue_booking', 'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame', 'organizer_request',
  'organizer_decision', 'tournament_closed', 'account_notice'));
create index notifications_user_created_idx on notifications (user_id, created_at desc);
alter table athlete_profiles add primary key (user_id);
create index team_members_team_status_idx on team_members (team_id, status);
${tableOf('sql/21-guardian-links-v1.sql', 'guardian_links')}
create index guardian_links_athlete_status_idx on guardian_links (athlete_id, status, requested_at desc);
${tableOf(EVENTS, 'team_events')}
create index team_events_team_starts_idx on team_events (team_id, starts_at);
alter table team_events add column reminded_at timestamptz, add column updated_by uuid;
${tableOf(STAFF, 'team_staff')}
${['is_team_staff', 'lock_team_for_staff', 'save_team_event', 'cancel_team_event'].map(name => functionOf(STAFF, name)).join('\n')}
revoke all on function lock_team_for_staff(uuid) from public;
grant usage on schema auth, public to anon, authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [COACH, HELPER, MUM, DAD, ASKED, KID, SISTER, WAITING, OTHER] = [1, 2, 3, 4, 5, 11, 12, 13, 14].map(id)
const TEAM = id(90), AWAY = id(91)
load(`insert into auth.users (id) select unnest(array['${[COACH, HELPER, MUM, DAD, ASKED, KID, SISTER, WAITING, OTHER].join("','")}']::uuid[]);
insert into athlete_profiles (user_id, display_name) values ('${KID}', 'kid'), ('${SISTER}', 'sister'), ('${WAITING}', 'waiting'), ('${OTHER}', 'other');
insert into teams (id, name, created_by, status) values ('${TEAM}', 'เสือน้อย', '${COACH}', 'draft'), ('${AWAY}', 'สิงโต', '${COACH}', 'draft');
insert into team_staff (team_id, user_id, status, adult_confirmed_at) values ('${TEAM}', '${HELPER}', 'accepted', now());
insert into team_members (team_id, athlete_id, status) values ('${TEAM}', '${KID}', 'accepted'), ('${TEAM}', '${SISTER}', 'accepted'), ('${TEAM}', '${WAITING}', 'pending'), ('${AWAY}', '${OTHER}', 'accepted');
insert into guardian_links (guardian_id, athlete_id, status, consent_at) values ('${MUM}', '${KID}', 'accepted', now()), ('${MUM}', '${SISTER}', 'accepted', now()),
  ('${DAD}', '${KID}', 'accepted', now()), ('${ASKED}', '${KID}', 'pending', now());`)

const main = read('sql/140-team-session-notices-v1.sql')
console.log(load(`\\x\n${read('sql/140-team-session-notices-precheck.sql')}`))
load(`alter table notifications rename constraint notifications_notification_type_check to kept; alter table notifications add constraint notifications_notification_type_check check (notification_type <> 'x')`)
check('another list of kinds than the one it was written for: refused', refusal(main).startsWith('SQL140: the kinds of notification'), true)
load(`alter table notifications drop constraint notifications_notification_type_check; alter table notifications rename constraint kept to notifications_notification_type_check`)
load(main); load(main)
const after = load(`\\x\n${read('sql/140-team-session-notices-postcheck.sql')}`)
console.log(after)
check('the postcheck', ['triggers|2', 'definer|t', 'app_can_call|f', 'kinds|16'].filter(line => !after.split('\n').includes(line)).join(), '')

// Fixed times: the next Wednesday 17:00 and Friday 9:05 in Bangkok, at least a week away.
const at = (weekday, time) => load(`select ((d::date + time '${time}') at time zone 'Asia/Bangkok')::text from generate_series(current_date + 7, current_date + 13, interval '1 day') d where extract(dow from d) = ${weekday}`)
const said = iso => load(`select to_char(timestamptz '${iso}' at time zone 'Asia/Bangkok', 'FMDD/FMMM')`)
const WED = at(3, '17:00'), FRI = at(5, '09:05')
const save = (n, when, { who = COACH, team = TEAM, title = 'ซ้อมทีม', place = 'สนามโรงเรียน' } = {}) => q(`select save_team_event('${id(n)}', '${team}', 'training', '${title}', '${when}', ${place ? `'${place}'` : 'null'}, null)`, who)
const cancel = (n, who = COACH) => q(`select cancel_team_event('${id(n)}')`, who)
const bells = (where = 'true') => q(`select string_agg(left(user_id::text, 8)::int || ' ' || title || ' / ' || body || ' / ' || href, E'\\n' order by user_id, title) from notifications where ${where}`)
const count = (where = 'true') => q(`select count(*) from notifications where ${where}`)
const clear = () => q('delete from notifications; delete from team_events')

await save(200, WED)
const fresh = `ทีม เสือน้อย มีนัดใหม่: ซ้อมทีม / พ. ${said(WED)} · 17:00 น. · สนามโรงเรียน · กดตอบว่ามาได้ไหม`
check('a new session: the athletes of the team and their guardians, each once; nobody who is not in yet, not the coach',
  await bells(), [`3 ${fresh} / /guardian#me-events`, `4 ${fresh} / /guardian#me-events`, `11 ${fresh} / /team-members#me-events`, `12 ${fresh} / /team-members#me-events`].join('\n'))
await q("update notifications set read_at = now(), created_at = now() - interval '1 minute'")
await save(200, WED)
check('the same save sent again tells nobody again', await count('read_at is null'), '0')

await save(201, FRI, { title: 'นัดแข่ง', place: null, who: HELPER })
check('another session has a bell of its own; no place, and none is said', await bells(`user_id = '${KID}' and read_at is null`), `11 ทีม เสือน้อย มีนัดใหม่: นัดแข่ง / ศ. ${said(FRI)} · 09:05 น. · กดตอบว่ามาได้ไหม / /team-members#me-events`)
await save(201, WED, { title: 'นัดแข่ง', place: null, who: HELPER })
check('sent again with another time: the same bell, with the right time', `${await count()} ${(await bells(`user_id = '${KID}' and title like '%นัดแข่ง'`)).includes('17:00 น.')}`, '8 true')

await q('update notifications set read_at = now()')
const held = await q(`select id from notifications where user_id = '${KID}' and title like '%ซ้อมทีม'`)
await cancel(200)
const off = `ทีม เสือน้อย ยกเลิกนัด: ซ้อมทีม / ไม่ต้องไปแล้ว · พ. ${said(WED)} · 17:00 น. · สนามโรงเรียน`
check('a cancelled one: everybody who was told is told', await bells('read_at is null'), [`3 ${off} / /guardian`, `4 ${off} / /guardian`, `11 ${off} / /team-members`, `12 ${off} / /team-members`].join('\n'))
check('and no bell is left that asks for an answer to it', `${await count()} ${await count("title like '%มีนัดใหม่: ซ้อมทีม'")} ${await count("notification_type = 'team_event_cancelled' and created_at > now() - interval '30 seconds'")}`, '8 0 4')
check('a tap in a list that was open before does not mark it read', await q(`with tap as (update notifications set read_at = now() where id = '${held}' returning 1) select count(*) from tap`), '0')
await q('update notifications set read_at = now()')
await cancel(200)
check('cancelled twice tells once', await count('read_at is null'), '0')
await cancel(201, HELPER)
check('the assistant coach cancels too', await count("read_at is null and notification_type = 'team_event_cancelled'"), '4')
await q(`insert into auth.users (id) values ('${id(15)}'); insert into athlete_profiles (user_id) values ('${id(15)}'); insert into team_members (team_id, athlete_id, status) values ('${TEAM}', '${id(15)}', 'accepted')`)
await save(202, WED); await q(`update team_members set status = 'removed' where athlete_id = '${id(15)}'`); await cancel(202)
check('somebody who has left the team is not told', (await bells(`user_id = '${id(15)}'`)).includes('มีนัดใหม่'), true)

await clear()
await q(`insert into team_events (id, team_id, kind, title, starts_at, created_by) values ('${id(210)}', '${TEAM}', 'training', 'past', now() - interval '1 hour', '${COACH}')`)
await cancel(210)
check('one that has already started, made late or cancelled, tells nobody', await count(), '0')
check('a stranger can neither make nor cancel one, and nobody is told', `${await save(211, WED, { who: DAD })} ${await cancel(210, DAD)} ${await count()}`, 'NOT_ALLOWED NOT_ALLOWED 0')
check('the app cannot call it itself', (await q('select notify_team_session()', COACH)).startsWith('permission denied'), true)

await Promise.all(Array.from({ length: 12 }, (_, n) => save(230 + n, WED, { who: n % 2 ? HELPER : COACH })))
await Promise.all(Array.from({ length: 24 }, (_, n) => cancel(230 + n % 12, n % 2 ? HELPER : COACH)))
check('12 made and cancelled at the same moment by two coaches: one bell each per session, all cancelled', `${await count()} ${await count("notification_type = 'team_event_cancelled'")}`, '48 48')
await clear()
await Promise.all([save(250, WED), save(250, WED), save(250, WED)])
check('the same save three times at once: one session, one bell each', `${await q('select count(*) from team_events')} ${await count()} ${(await bells(`user_id = '${KID}'`)).includes('มีนัดใหม่: ')}`, '1 4 true')
await clear()
await save(251, WED, { title: 'ก'.repeat(80), place: 'ข'.repeat(120) }); await q(`update teams set name = repeat('ค', 150) where id = '${TEAM}'`); await save(252, WED, { title: 'ก'.repeat(80) }); await cancel(252)
check('the longest names still save', await count(), '8')

// A hundred times the usual: 2,000 athletes with a guardian each, in a table with 200,000 other bells.
await clear()
load(`insert into auth.users (id) select ('1' || lpad(n::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid from generate_series(1, 4000) n;
insert into athlete_profiles (user_id) select ('1' || lpad(n::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid from generate_series(1, 2000) n;
insert into team_members (team_id, athlete_id, status) select '${TEAM}', user_id, 'accepted' from athlete_profiles where user_id::text like '1%';
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select ('1' || lpad((n + 2000)::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid, ('1' || lpad(n::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid, 'accepted', now() from generate_series(1, 2000) n;
insert into notifications (user_id, notification_type, title, source_key) select '${OTHER}', 'team_status', 'x', 'old:' || n from generate_series(1, 200000) n;
alter table team_events disable trigger user;
insert into teams (id, name, created_by) select ('2' || lpad(n::text, 7, '0') || '-0000-4000-8000-000000000000')::uuid, 'x', '${COACH}' from generate_series(1, 5000) n;
insert into team_events (id, team_id, kind, title, starts_at, created_by) select gen_random_uuid(), id, 'training', 'x', now() + interval '1 day', '${COACH}' from teams, generate_series(1, 10) where id::text like '2%';
alter table team_events enable trigger user;
analyze;`)
let start = Date.now()
await save(260, WED)
console.log(`4,004 people told in ${Date.now() - start} ms`)
check('4,004 people told within 2 seconds', Date.now() - start < 2000 && await count("source_key not like 'old:%' and user_id <> '" + OTHER + "'") === '4004', true)

load(read('sql/140-team-session-notices-down.sql'))
await clear(); await save(270, WED); await cancel(270)
check('rolled back: sessions work, and nobody is told', `${await q('select count(*) from team_events where cancelled_at is not null')} ${await count()}`, '1 0')
load(main)
check('and it goes on again', load(`\\x\n${read('sql/140-team-session-notices-postcheck.sql')}`).includes('triggers|2'), true)
console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
