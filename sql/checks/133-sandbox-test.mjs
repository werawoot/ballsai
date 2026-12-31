// Sandbox only for SQL133, never Staging or Production. It makes an empty local database d133 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own SQL under SQL133, applies 133 twice, tries it, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/133-sandbox-test.mjs
// With "nolock" as an argument the lock on the tournament is taken out first: the checks of the same moment must then fail.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd133') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}` }).toString().trim()
const q = (sql, user, role) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd133', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = typeof want === 'function' ? want(got) : got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

load('drop database if exists d133', 'postgres'); load('create database d133', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(`alter table tournaments add column max_teams int, add column fee numeric;
alter table teams add column members text default '' check (members = ''), add column kind text not null default 'entry', add column source_team_id uuid, add column created_at timestamp default now(),
  alter column created_by set not null, alter column status set not null,
  add constraint teams_kind_check check ((kind = 'entry' and tournament_id is not null) or (kind = 'club' and tournament_id is null and status = 'draft'));
create unique index teams_one_registration_per_user_per_tournament_idx on teams (tournament_id, created_by);
create index teams_tournament_id_idx on teams (tournament_id);
create table match_results (id uuid primary key default gen_random_uuid(), tournament_id uuid, team_a_id uuid references teams(id) on delete cascade, team_b_id uuid references teams(id) on delete cascade, status text default 'confirmed');
create function record_match_result(uuid,uuid,uuid,uuid,integer,integer,jsonb,text,text,uuid) returns uuid language sql as $$select null::uuid$$;
alter table team_members add column invited_by uuid;
-- The three rules of the table, as both projects have them (read 31 Dec 2026).
alter table teams enable row level security;
create policy teams_select on teams for select to authenticated using (created_by = auth.uid() or is_admin() or exists (select 1 from tournaments tr where tr.id = teams.tournament_id and tr.organizer_id = auth.uid()));
create policy teams_insert on teams for insert to authenticated with check (created_by = auth.uid() and status = 'pending' and exists (select 1 from tournaments tr where tr.id = teams.tournament_id and tr.status = 'open'));
create policy teams_update on teams for update to authenticated using (is_admin() or exists (select 1 from tournaments tr where tr.id = teams.tournament_id and tr.organizer_id = auth.uid())) with check (is_admin() or exists (select 1 from tournaments tr where tr.id = teams.tournament_id and tr.organizer_id = auth.uid()));
${functionOf('sql/78-own-team-v1.sql', 'keep_as_my_team')}
${functionOf('sql/99-submit-team-permission-v1.sql', 'submit_tournament_team_safely')}
grant usage on schema auth, public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;`)
load(read('sql/55-tournament-fixtures-v1.sql'))
const main = read('sql/133-organizer-added-teams-v1.sql'), LOCK = 'from public.tournaments where id = p_tournament_id for update;'
if (!main.includes(LOCK)) throw new Error('the lock is not where this test looks for it')
const applied = process.argv.includes('nolock') ? main.replace(LOCK, 'from public.tournaments where id = p_tournament_id;') : main
console.log(load(`\\x\n${read('sql/133-organizer-added-teams-precheck.sql')}`))
load(applied); load(applied)
console.log(load(`\\x\n${read('sql/133-organizer-added-teams-postcheck.sql')}`))

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [ORG, ORG2, ADMIN, USER, COACH, COACH2, ATHLETE] = [1, 2, 3, 4, 5, 6, 7].map(id)
const [T, FULL, DRAFT, ORPHAN, BIG, REG, DRAFTED, CLUB] = [11, 12, 13, 14, 15, 21, 22, 23].map(id)
load(`insert into profiles values ('${ORG}', 'organizer'), ('${ORG2}', 'organizer'), ('${ADMIN}', 'admin'), ('${USER}', 'user'), ('${COACH}', 'user'), ('${COACH2}', 'user');
insert into auth.users (id) select unnest(array['${ORG}', '${ORG2}', '${ADMIN}', '${USER}', '${COACH}', '${COACH2}', '${ATHLETE}']::uuid[]);
insert into tournaments (id, organizer_id, name, status, max_teams, fee) values ('${T}', '${ORG}', 'cup', 'closed', null, 500), ('${FULL}', '${ORG}', 'full', 'open', 3, 0),
  ('${DRAFT}', '${USER}', 'draft', 'draft', null, 0), ('${ORPHAN}', null, 'nobody''s', 'open', null, 0), ('${BIG}', '${ORG}', 'big', 'open', null, 0);
insert into teams (id, tournament_id, name, status, created_by, kind) values ('${REG}', '${T}', 'Lions  FC', 'pending', '${COACH}', 'entry'), ('${DRAFTED}', '${T}', 'Drafted', 'draft', '${COACH2}', 'entry'), ('${CLUB}', null, 'Club', 'draft', '${COACH}', 'club');`)
const add = ({ team = randomUUID(), t = T, name = `Team ${randomUUID()}`, user = ORG, role = 'authenticated' } = {}) => q(`select save_added_team(${team ? `'${team}'` : 'null'}, '${t}', ${name === null ? 'null' : `'${name}'`})`, user, role)
const remove = (team, user = ORG, role = 'authenticated') => q(`select remove_added_team('${team}')`, user, role)
const row = team => q(`select name || '|' || status || '|' || kind || '|' || coalesce(created_by::text, 'no coach') from teams where id = '${team}'`)
const isId = value => /^[0-9a-f-]{36}$/.test(value)
const count = (t = T) => q(`select count(*) from teams where tournament_id = '${t}'`)
const [ONE, TWO] = [31, 32].map(id)

check('a team is added by name, confirmed at once, also after registration closed and with a fee', await add({ team: ONE, name: '  โรงเรียน   ก ' }), ONE)
check('it has a clean name and no coach', await row(ONE), 'โรงเรียน ก|confirmed|entry|no coach')
check('a retry is the same team', `${await add({ team: ONE, name: 'โรงเรียน ก' })} ${await count()}`, `${ONE} 3`)
check('the organizer adds more than one', await add({ team: TWO, name: 'Tigers' }), TWO)
check('nobody is told about a team without a coach', await q('select count(*) from notifications'), '0')
check('the organizer reads it', await q(`select count(*) from teams where id = '${ONE}'`, ORG, 'authenticated'), '1')
check('it is not among the organizer\'s own teams', await q(`select count(*) from teams where created_by = '${ORG}'`, ORG, 'authenticated'), '0')
check('a coach does not read it', await q(`select count(*) from teams where id = '${ONE}'`, COACH, 'authenticated'), '0')
check('a name another added team has, in other letters', await add({ name: 'tigers ' }), 'TEAM_NAME_TAKEN')
check('a name a coach registered', await add({ name: 'lions fc' }), 'TEAM_NAME_TAKEN')
check('a draft nobody submitted does not hold its name', await add({ team: id(33), name: 'Drafted' }), id(33))
check('the same name in another tournament', await add({ t: BIG, name: 'Tigers' }), isId)
check('a name is corrected', `${await add({ team: TWO, name: 'Tigers A' })} ${await row(TWO)}`, `${TWO} Tigers A|confirmed|entry|no coach`)
check('its own name in other letters is a correction too', await add({ team: TWO, name: 'TIGERS a' }), TWO)
check('not to a name that is taken', await add({ team: TWO, name: 'Lions FC' }), 'TEAM_NAME_TAKEN')

const before = await q('select md5(string_agg(t::text, chr(10) order by id)) from teams t')
for (const [name, options, want] of [
  ['not signed in', { user: null }, 'AUTH_REQUIRED'], ['a coach', { user: COACH }, 'NOT_ALLOWED'], ['another organizer', { user: ORG2 }, 'NOT_ALLOWED'],
  ['the owner of a draft without the role', { user: USER, t: DRAFT }, 'NOT_ALLOWED'], ['a tournament with no organizer', { t: ORPHAN }, 'NOT_ALLOWED'], ['an unknown tournament', { t: id(99) }, 'TOURNAMENT_NOT_FOUND'],
  ['one letter', { name: 'A' }, 'INVALID_TEAM_NAME'], ['81 letters', { name: 'A'.repeat(81) }, 'INVALID_TEAM_NAME'], ['no name', { name: null }, 'INVALID_TEAM_NAME'], ['no id', { team: null }, 'INVALID_TEAM'],
  ['a coach\'s team', { team: REG, name: 'Mine now' }, 'NOT_ALLOWED'], ['a coach\'s club', { team: CLUB, name: 'Mine now' }, 'NOT_ALLOWED'], ['a team of another tournament', { team: ONE, t: BIG, name: 'Moved' }, 'NOT_ALLOWED'],
  ['a visitor', { role: 'anon' }, got => got.includes('permission denied')],
]) check(`refused: ${name}`, await add(options), want)
for (const [name, call, want] of [
  ['a coach\'s registration', () => remove(REG), 'NOT_ALLOWED'], ['by another organizer', () => remove(ONE, ORG2), 'NOT_ALLOWED'], ['by a coach', () => remove(ONE, COACH), 'NOT_ALLOWED'],
  ['a coach\'s club', () => remove(CLUB, COACH), 'NOT_ALLOWED'], ['not signed in', () => remove(ONE, null), 'AUTH_REQUIRED'], ['by a visitor', () => remove(ONE, ORG, 'anon'), got => got.includes('permission denied')],
]) check(`not removed: ${name}`, await call(), want)
for (const [name, sql] of [['the coach', `created_by = null`], ['the name', `name = 'x'`], ['the tournament', `tournament_id = '${BIG}'`]]) {
  check(`on the table nobody changes ${name}`, await q(`update teams set ${sql} where id = '${REG}'`, ORG, 'authenticated'), got => got.includes('permission denied'))
}
check('keep as my team: a team without a coach is nobody\'s', await q(`select keep_as_my_team('${ONE}')`, USER, 'authenticated'), 'NOT_ALLOWED')
check('not the organizer\'s either', await q(`select keep_as_my_team('${ONE}')`, ORG, 'authenticated'), 'NOT_ALLOWED')
check('refusals changed nothing', await q('select md5(string_agg(t::text, chr(10) order by id)) from teams t'), before)
check('a coach still keeps their own', await q(`select keep_as_my_team('${REG}')`, COACH, 'authenticated'), isId)
check('the organizer still answers a registration', await q(`update teams set status = 'confirmed' where id = '${REG}' returning status`, ORG, 'authenticated'), 'confirmed')
check('an admin adds and removes in any tournament', `${isId(await add({ team: id(34), t: ORPHAN, user: ADMIN }))} ${await remove(id(34), ADMIN)}`, 'true deleted')
check('a club always has a coach', await q(`insert into teams (name, status, kind) values ('x', 'draft', 'club')`), got => got.includes('teams_added_by_organizer_check'))
check('a draft always has a coach', await q(`insert into teams (name, status, kind, tournament_id) values ('x', 'draft', 'entry', '${T}')`), got => got.includes('teams_added_by_organizer_check'))

check('taken out again', `${await remove(id(33))} ${await remove(id(33))}`, 'deleted already_gone')
load(`insert into tournament_fixtures (tournament_id, fixture_key, stage, round, home_team_id, away_team_id, created_by) values ('${T}', 'L1', 'league', 1, '${ONE}', '${REG}', '${ORG}');
insert into match_results (tournament_id, team_a_id, team_b_id, status) values ('${T}', '${REG}', '${TWO}', 'void')`)
check('not while the draw names it', await remove(ONE), 'TEAM_IN_DRAW')
check('not with a result, a cancelled one too', await remove(TWO), 'TEAM_HAS_RESULTS')
check('its name can still be corrected', await add({ team: TWO, name: 'Tigers B' }), TWO)

// Places: 3 in this tournament.
await add({ t: FULL, name: 'P1' }); await add({ team: id(41), t: FULL, name: 'P2' })
load(`insert into teams (id, tournament_id, name, status, created_by) values ('${id(42)}', '${FULL}', 'Coach', 'draft', '${COACH}'); insert into team_members (team_id, athlete_id, status) values ('${id(42)}', '${ATHLETE}', 'accepted')`)
check('a coach\'s draft holds no place', await add({ t: FULL, name: 'P3', team: id(43) }), id(43))
check('the tournament is full', await add({ t: FULL, name: 'P4' }), 'TOURNAMENT_FULL')
check('full for the coach too: an added team holds a place', await q(`select submit_tournament_team_safely('${id(42)}')`, COACH, 'authenticated'), 'TOURNAMENT_FULL')
check('a name is corrected in a full one', await add({ t: FULL, name: 'P3b', team: id(43) }), id(43))
await remove(id(43))
check('a place given back is the coach\'s', await q(`select submit_tournament_team_safely('${id(42)}')`, COACH, 'authenticated'), '')
load(`insert into teams (tournament_id, name, status) select '${BIG}', 'T' || n, 'confirmed' from generate_series(1, 255) n`)
check('no more than a draw takes', `${await count(BIG)} ${await add({ t: BIG })}`, '256 TOO_MANY_TEAMS')

// Everybody waits at the tournament's row and is let go together, so they really meet.
async function together(t, calls) {
  const gate = spawn('psql', ['-qAt', '-d', 'd133', '-c', `begin; select 1 from tournaments where id = '${t}' for update; select 1 from teams where tournament_id = '${t}' for update; select pg_sleep(1.2); commit`], { stdio: 'ignore' })
  const opened = new Promise(done => gate.once('exit', done))
  await wait(300)
  const answers = await Promise.all(calls.map(call => call()))
  await opened
  return answers
}
const tally = answers => Object.entries(answers.reduce((all, answer) => ({ ...all, [isId(answer) ? 'added' : answer]: (all[isId(answer) ? 'added' : answer] ?? 0) + 1 }), {})).sort().map(pair => pair.join(' ')).join(', ')
load(`delete from teams where tournament_id = '${FULL}' and created_by is null; delete from team_members; delete from teams where tournament_id = '${FULL}'`)
check('12 different teams at the same moment, 3 places', `${tally(await together(FULL, Array.from({ length: 12 }, (_, n) => () => add({ t: FULL, name: `S${n}` }))))}; ${await count(FULL)} rows`, 'TOURNAMENT_FULL 9, added 3; 3 rows')
load(`delete from teams where tournament_id = '${FULL}'; update tournaments set max_teams = null where id = '${FULL}'`)
check('12 people add one name at the same moment', `${tally(await together(FULL, Array.from({ length: 12 }, () => () => add({ t: FULL, name: 'Same' }))))}; ${await count(FULL)} rows`, 'TEAM_NAME_TAKEN 11, added 1; 1 rows')
load(`delete from teams where tournament_id = '${FULL}'; update tournaments set max_teams = 1 where id = '${FULL}';
insert into teams (id, tournament_id, name, status, created_by) values ('${id(44)}', '${FULL}', 'Coach', 'draft', '${COACH}'); insert into team_members (team_id, athlete_id, status) values ('${id(44)}', '${ATHLETE}', 'accepted')`)
await together(FULL, [() => q(`select submit_tournament_team_safely('${id(44)}')`, COACH, 'authenticated'), ...Array.from({ length: 11 }, () => () => add({ t: FULL }))])
check('a coach enters while 11 teams are added, 1 place', await q(`select count(*) from teams where tournament_id = '${FULL}' and status in ('pending', 'confirmed')`), '1')
load(`delete from team_members; delete from teams where tournament_id = '${FULL}'; update tournaments set max_teams = null where id = '${FULL}'`)
await add({ t: FULL, name: 'Same' })
const twice = randomUUID()
check('one request sent 12 times', `${tally(await together(FULL, Array.from({ length: 12 }, () => () => add({ t: FULL, team: twice, name: 'Once' }))))}; ${await count(FULL)} rows`, 'added 12; 2 rows')

load(read('sql/133-organizer-added-teams-down.sql')); load(read('sql/133-organizer-added-teams-down.sql'))
check('rolled back: adding is gone', await add(), got => got.includes('does not exist'))
check('and the added teams stay', await row(TWO), 'Tigers B|confirmed|entry|no coach')
load(applied)
check('applied again after the rollback', await add(), isId)
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
