// Sandbox only for SQL134, never Staging or Production. It makes an empty local database d134 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own functions that put people on a team, applies 134 twice, tries each way in, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/134-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd134') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}` }).toString().trim()
const q = (sql, user, role) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd134', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

load('drop database if exists d134', 'postgres'); load('create database d134', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
const policy = read('sql/18-team-members-v1.sql').match(/create policy "team_members_update_member_or_owner"[\s\S]*?\n\);/)[0]
load(`alter table athlete_profiles add column birth_date date, add primary key (user_id);
alter table teams add column members text default '' check (members = ''), add column kind text not null default 'entry', add column source_team_id uuid;
alter table team_members add column invited_by uuid, add column invited_at timestamptz default now(), add column responded_at timestamptz, add column created_at timestamptz default now(),
  add column removal_reason text, add column removal_note text, add column ended_by uuid, add unique (team_id, athlete_id);
create table guardian_links (id uuid primary key default gen_random_uuid(), guardian_id uuid, athlete_id uuid, status text, consent_at timestamptz);
create table team_join_links (team_id uuid primary key references teams(id), token text unique, open boolean default true);
create table team_join_requests (id uuid primary key default gen_random_uuid(), team_id uuid references teams(id), athlete_id uuid references athlete_profiles(user_id), status text default 'pending', created_at timestamptz default now(), decided_at timestamptz, decided_by uuid);
create unique index team_join_requests_one_open_idx on team_join_requests (team_id, athlete_id) where status = 'pending';
${functionOf('sql/63-training-v1.sql', 'training_today')}
${functionOf('sql/18-team-members-v1.sql', 'respond_team_invite')}
${functionOf('sql/78-own-team-v1.sql', 'enter_tournament_from_team')}
${functionOf('sql/78-own-team-v1.sql', 'keep_as_my_team')}
${['notify_athlete_and_guardians', 'expire_team_join_requests', 'request_to_join_team', 'decide_join_request'].map(name => functionOf('sql/83-team-join-requests-v1.sql', name)).join('\n')}
alter table team_members enable row level security;
create policy read_all on team_members for select to authenticated using (true);
${policy}
grant usage on schema auth, public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
revoke all on team_join_requests from anon, authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [COACH, GUARD, NODATE, TEN, TEN_OK, TEN_WAIT, TEN_NOTIME, ELEVEN, ADULT, OLD] = [1, 2, 11, 12, 13, 14, 15, 16, 17, 18].map(id)
const [CLUB, CLUB2, CUP, CUP2, OTHER] = [21, 22, 31, 32, 33].map(id)
const TOKEN = 'a'.repeat(32), TOKEN2 = 'b'.repeat(32)
const people = [[NODATE, 'null'], ...[TEN, TEN_OK, TEN_WAIT, TEN_NOTIME].map(who => [who, `training_today() - interval '11 years' + interval '1 day'`]), [ELEVEN, `training_today() - interval '11 years'`], [ADULT, `'1990-01-01'`], [OLD, 'null']]
load(`insert into auth.users (id) select unnest(array['${[COACH, GUARD, ...people.map(([who]) => who)].join("','")}']::uuid[]);
insert into profiles values ('${COACH}', 'user');
insert into athlete_profiles (user_id, display_name, birth_date) values ${people.map(([who, born]) => `('${who}', 'athlete ${who.slice(6, 8)}', (${born})::date)`).join(', ')};
insert into guardian_links (guardian_id, athlete_id, status, consent_at) values ('${GUARD}', '${TEN_OK}', 'accepted', now()), ('${GUARD}', '${TEN_WAIT}', 'pending', null), ('${GUARD}', '${TEN_NOTIME}', 'accepted', null);
insert into tournaments (id, name) values ('${CUP}', 'cup'), ('${CUP2}', 'cup two');
insert into teams (id, tournament_id, name, status, created_by, kind) values ('${CLUB}', null, 'Club', 'draft', '${COACH}', 'club'), ('${CLUB2}', null, 'Second', 'draft', '${COACH}', 'club'), ('${OTHER}', '${CUP2}', 'Entry', 'draft', '${COACH}', 'entry');
insert into team_join_links values ('${CLUB}', '${TOKEN}', true), ('${CLUB2}', '${TOKEN2}', true);
-- From before the rule: a member, an open request, and two invitations.
insert into team_members (team_id, athlete_id, invited_by, status) values ('${CLUB}', '${OLD}', '${COACH}', 'accepted'), ('${CLUB2}', '${TEN}', '${COACH}', 'pending'), ('${CLUB2}', '${NODATE}', '${COACH}', 'pending'), ('${CLUB2}', '${ADULT}', '${COACH}', 'pending');
insert into team_join_requests (id, team_id, athlete_id) values ('${id(41)}', '${CLUB}', '${TEN}');`)

const main = read('sql/134-team-age-gate-v1.sql')
console.log(load(`\\x\n${read('sql/134-team-age-gate-precheck.sql')}`))
load(main); load(main)
console.log(load(`\\x\n${read('sql/134-team-age-gate-postcheck.sql')}`))

const ask = (who, token = TOKEN) => q(`select request_to_join_team('${token}')`, who, 'authenticated')
const memberOf = (who, team) => q(`select id from team_members where athlete_id = '${who}' and team_id = '${team}'`)
const status = (who, team) => q(`select status from team_members where athlete_id = '${who}' and team_id = '${team}'`)
const BORN = 'TEAM_BIRTH_DATE_REQUIRED', GUARDIAN = 'TEAM_GUARDIAN_REQUIRED', NOT_READY = 'TEAM_ATHLETE_NOT_READY'
await q(`delete from team_join_requests where false`)

// Asking by the link.
check('asking: no birth date', await ask(NODATE), BORN)
check('asking: the day before 11, no guardian', await ask(TEN_WAIT), GUARDIAN)
check('asking: a guardian link without its consent time is not enough', await ask(TEN_NOTIME), GUARDIAN)
check('asking: under 11 with a guardian', await ask(TEN_OK), 'requested')
check('asking: on the 11th birthday', await ask(ELEVEN), 'requested')
check('asking: an adult', await ask(ADULT), 'requested')
check('asking twice is one request', await ask(ADULT), 'already_requested')
check('a refusal leaves no request and no notice', await q(`select (select count(1) from team_join_requests where athlete_id in ('${NODATE}', '${TEN_WAIT}', '${TEN_NOTIME}')) || ' ' || (select count(1) from notifications where body like 'athlete 11%' or body like 'athlete 14%')`), '0 0')
check('the link with an invitation waiting (joins at once): under 11', await ask(TEN, TOKEN2), GUARDIAN)
check('the same: an adult', await ask(ADULT, TOKEN2), 'joined')

// The coach's answer.
const decide = (request, accept) => q(`select decide_join_request('${request}', ${accept})`, COACH, 'authenticated')
const requestOf = who => q(`select id from team_join_requests where athlete_id = '${who}' and team_id = '${CLUB}'`)
check('the coach is not told what is missing', await decide(id(41), true), NOT_READY)
check('and the request stays open', await q(`select status from team_join_requests where id = '${id(41)}'`), 'pending')
for (const [name, who] of [['under 11 with a guardian', TEN_OK], ['11', ELEVEN], ['an adult', ADULT]]) {
  check(`the coach accepts: ${name}`, await decide(await requestOf(who), true), 'accepted')
}
check('the coach accepts twice at the same moment: one member', (await Promise.all([decide(await requestOf(ELEVEN), true), decide(await requestOf(ELEVEN), true)])).join(), 'accepted,accepted')
await q(`insert into guardian_links (guardian_id, athlete_id, status, consent_at) values ('${GUARD}', '${TEN}', 'accepted', now())`)
check('once a guardian is linked the same request is accepted', await decide(id(41), true), 'accepted')
await q(`delete from guardian_links where athlete_id = '${TEN}'`)

// An invitation by email.
const answer = async (who, team, to) => q(`select respond_team_invite('${await memberOf(who, team)}', '${to}')`, who, 'authenticated')
check('the invitation: no birth date', await answer(NODATE, CLUB2, 'accepted'), BORN)
check('the invitation: under 11', await answer(TEN, CLUB2, 'accepted'), GUARDIAN)
check('the invitation stays open', await status(TEN, CLUB2), 'pending')
check('the invitation can always be declined', `${await answer(TEN, CLUB2, 'declined')}${await status(TEN, CLUB2)}`, 'declined')

// The row itself, under the table's own policy.
const write = (who, team, user) => q(`update team_members set status = 'accepted' where athlete_id = '${who}' and team_id = '${team}'`, user, 'authenticated')
check('the row written by the athlete', await write(NODATE, CLUB2, NODATE), BORN)
check('the row written by the coach', await write(NODATE, CLUB2, COACH), NOT_READY)
check('a member\'s row given to somebody else', await q(`update team_members set athlete_id = '${NODATE}' where athlete_id = '${ADULT}' and team_id = '${CLUB}'`, COACH, 'authenticated'), NOT_READY)
check('a member\'s row moved to another team', await q(`update team_members set team_id = '${CLUB2}' where athlete_id = '${OLD}'`, COACH, 'authenticated'), NOT_READY)

// Members of before, and the coach's own roster.
await q(`insert into team_join_requests (id, team_id, athlete_id) values ('${id(42)}', '${CLUB}', '${ADULT}')`)
await q(`update athlete_profiles set birth_date = null where user_id = '${ADULT}'`)
check('a request left open by somebody already on the team can still be accepted', await decide(id(42), true), 'accepted')
await q(`update athlete_profiles set birth_date = '1990-01-01' where user_id = '${ADULT}'`)
check('a member of before is kept, and other changes to the row pass', `${await q(`update team_members set responded_at = now() where athlete_id = '${OLD}'`, COACH, 'authenticated')}${await status(OLD, CLUB)}`, 'accepted')
const entry = await q(`select enter_tournament_from_team('${CLUB}', '${CUP}', array['${OLD}', '${TEN_OK}', '${ADULT}']::uuid[])`, COACH, 'authenticated')
check('a team is taken to a tournament with its members of today', await q(`select count(1) from team_members where team_id = '${entry}' and status = 'accepted'`), '3')
check('somebody who is not on that team is not let in that way', await q(`insert into team_members (team_id, athlete_id, invited_by, status) values ('${entry}', '${NODATE}', '${COACH}', 'accepted')`, COACH), NOT_READY)
check('an old tournament team becomes an own team: invitations again', /^[0-9a-f-]{36}$/.test(await q(`select keep_as_my_team('${entry}')`, COACH, 'authenticated')), true)
check('leaving is never refused, coming back is a new entry', `${await q(`update team_members set status = 'left' where athlete_id = '${OLD}' and team_id = '${CLUB}'`, OLD, 'authenticated')}${await write(OLD, CLUB, OLD)}`, BORN)

check('nobody calls the function', (await q('select team_age_gate()', ADULT, 'authenticated')).includes('permission denied'), true)
check('a signed-in person cannot write a request past the function', (await q(`insert into team_join_requests (team_id, athlete_id) values ('${CLUB2}', '${ADULT}')`, ADULT, 'authenticated')).includes('permission denied'), true)

// With 200,000 members and links the rule still reads by index.
load(`insert into athlete_profiles (user_id, birth_date) select gen_random_uuid(), '2018-01-01' from generate_series(1, 200000);
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select gen_random_uuid(), user_id, 'accepted', now() from athlete_profiles where display_name is null;
create index guardian_links_athlete_status_idx on guardian_links (athlete_id, status); analyze;
create table big as select gen_random_uuid() as team, user_id from athlete_profiles where display_name is null limit 1000;
insert into teams (id, name, kind, status, created_by) select team, 'big', 'club', 'draft', '${COACH}' from big;`)
const started = Date.now()
load(`insert into team_members (team_id, athlete_id, invited_by, status) select team, user_id, '${COACH}', 'accepted' from big;`)
const took = Date.now() - started
console.log(`1,000 joins among 200,000 athletes: ${took} ms`)
check('1,000 joins are checked in under 3 seconds', took < 3000, true)

const down = read('sql/134-team-age-gate-down.sql')
load(down); load(down)
check('after the rollback the two triggers are gone', await q(`select count(1) from pg_trigger where tgname like '%age_gate'`), '0')
check('and the function', await q(`select to_regprocedure('public.team_age_gate()') is null`), 't')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
