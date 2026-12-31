// Sandbox only for SQL132, never Staging or Production. It makes an empty local database d132 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own SQL under SQL132, applies 132 twice, tries it, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/132-sandbox-test.mjs
// With "nolock" as an argument the lock is taken out first: the checks of people recording at the same moment must then fail.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd132') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}` }).toString().trim()
const q = (sql, user, role) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd132', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = typeof want === 'function' ? want(got) : got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

load('drop database if exists d132', 'postgres'); load('create database d132', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(read('sql/ballsai-rating-v1.sql'))
load(`${functionOf('sql/production-hardening.sql', 'record_match_result_safely')}
${functionOf('sql/86-athlete-family-notifications-v1.sql', 'match_score_line')}
create function public.notify_athlete_family(uuid, text, text, text, text, text, text, text) returns void language sql as $$ $$;
${functionOf('sql/88-notification-wording-v1.sql', 'notify_match_result_created')}
${functionOf('sql/88-notification-wording-v1.sql', 'notify_match_result_voided')}
create trigger notify_created after insert on match_results for each row execute function notify_match_result_created();
create trigger notify_voided after update of status on match_results for each row execute function notify_match_result_voided();
-- The roster guard, as both projects have it.
create function public.assert_match_performance_roster_member() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  if not exists (select 1 from public.team_members m join public.player_ranks r on r.player_id = m.athlete_id
                 where r.id = new.player_rank_id and m.team_id = new.team_id and m.status = 'accepted') then
    raise exception 'PLAYER_NOT_ACCEPTED_ON_TEAM_ROSTER' using errcode = '42501';
  end if; return new; end $$;
create trigger match_performance_roster_guard before insert on match_player_performances for each row execute function assert_match_performance_roster_member();
create index if not exists match_results_tournament_created_idx on match_results (tournament_id, created_at desc);
grant usage on schema auth, public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;`)
for (const name of ['55-tournament-fixtures-v1', '60-match-result-request-id-v1', '61-first-match-rank-v1', '65-match-result-void-null-safe-v1', '56-fixture-results-v1']) load(read(`sql/${name}.sql`))
const main = read('sql/132-score-only-results-v1.sql'), LOCK = '  perform 1 from public.tournaments where id = p_tournament_id for update;\n'
if (!main.includes(LOCK)) throw new Error('the lock is not where this test looks for it')
const applied = process.argv.includes('nolock') ? main.replace(LOCK, '') : main
load(applied); load(applied)
console.log(load(`\\x\n${read('sql/132-score-only-results-postcheck.sql')}`))

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [ORG, ORG2, ADMIN, USER, NOBODY, COACH, ATHLETE, NEW, RICH] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id)
const [T, DRAFT, ORPHAN, A, B, C, D, PENDING, OTHER, RANK, RANK_RICH] = [11, 12, 13, 21, 22, 23, 24, 25, 26, 31, 32].map(id)
load(`insert into profiles values ('${ORG}', 'organizer'), ('${ORG2}', 'organizer'), ('${ADMIN}', 'admin'), ('${USER}', 'user'), ('${COACH}', 'user');
insert into auth.users (id) select unnest(array['${ORG}', '${ORG2}', '${ADMIN}', '${USER}', '${NOBODY}', '${COACH}', '${ATHLETE}', '${NEW}', '${RICH}']::uuid[]);
insert into tournaments (id, organizer_id, name) values ('${T}', '${ORG}', 'cup'), ('${DRAFT}', '${USER}', 'draft'), ('${ORPHAN}', null, 'nobody''s');
insert into teams (id, tournament_id, name, status, created_by) values ('${A}', '${T}', 'A', 'confirmed', '${COACH}'), ('${B}', '${T}', 'B', 'confirmed', null),
  ('${C}', '${T}', 'C', 'confirmed', null), ('${D}', '${T}', 'D', 'confirmed', null), ('${PENDING}', '${T}', 'P', 'pending', null), ('${OTHER}', '${DRAFT}', 'O', 'confirmed', null);
insert into team_members (team_id, athlete_id, status) values ('${A}', '${ATHLETE}', 'accepted'), ('${A}', '${NEW}', 'accepted'), ('${A}', '${RICH}', 'accepted');
insert into athlete_profiles values ('${NEW}', 'football', 'New', 'X', 'FW', true);
insert into player_ranks (id, player_id, player_name, sport, season, ovr, pts) values ('${RANK}', '${ATHLETE}', 'Ranked', 'football', '2027', 60, 1000), ('${RANK_RICH}', '${RICH}', 'Rich', 'football', '2027', 99, 9000);`)

const record = ({ a = A, b = B, scoreA = 3, scoreB = 1, athletes = [], user = ORG, t = T, request = randomUUID(), seen = null, role = 'authenticated' } = {}) =>
  q(`select public.record_match_result('${request}', '${t}', '${a}', '${b}', ${scoreA}, ${scoreB}, ${athletes ? `'${JSON.stringify(athletes)}'::jsonb` : 'null'}, 'football', '2027', ${seen ? `'${seen}'` : 'null'})`, user, role)
const isId = value => /^[0-9a-f-]{36}$/.test(value)
const count = () => q('select count(*) from match_results')
const cancel = result => q(`select void_match_result_safely('${result}')`, ORG, 'authenticated')
const request = randomUUID()

const first = await record({ request })
check('a score alone is recorded', first, isId)
check('nobody gets a rating, an event or a performance', await q("select (select count(*) from player_ratings) || '/' || (select count(*) from rating_events) || '/' || (select count(*) from match_player_performances)"), '0/0/0')
check('the same request returns the first result', await record({ request }), first)
check('one row', await count(), '1')
check('the coach reads the score and that only named athletes change', await q('select title || body from notifications'), got => got.includes('3–1') && got.includes('เฉพาะนักกีฬาที่ผู้จัดใส่ชื่อ'))
check('the same teams again are asked about', await record(), 'REPEAT_MATCH')
check('the other way round too', await record({ a: B, b: A }), 'REPEAT_MATCH')
check('with another score too', await record({ scoreA: 0, scoreB: 0 }), 'REPEAT_MATCH')
const second = await record({ scoreA: 2, scoreB: 2, seen: first })
check('another match is recorded once it is said to be one', second, isId)
check('having seen the first does not cover the second', await record({ seen: first }), 'REPEAT_MATCH')
check('another account cannot use the request', await record({ request, user: ADMIN }), 'REQUEST_ID_TAKEN')
check('a score alone can be cancelled', await cancel(second), '0')
check('the cancelling notice speaks of named athletes', await q("select count(*) from notifications where body like '%ที่มีชื่อในผลนี้%'"), '1')
check('a cancelled result is not a repeat', await record({ seen: first }), isId)
load("update match_results set created_at = now() - interval '3 hours 1 minute'")
check('after 3 hours nobody is asked', await record(), isId)

const before = await count()
for (const [name, options, want] of [
  ['not signed in', { user: null }, 'AUTH_REQUIRED'], ['an ordinary account', { user: USER }, 'FORBIDDEN'], ['an account with no profile', { user: NOBODY }, 'FORBIDDEN'],
  ['another organizer', { user: ORG2 }, 'FORBIDDEN'], ['the owner of a draft without the role', { user: USER, t: DRAFT }, 'FORBIDDEN'], ['a tournament with no organizer', { t: ORPHAN }, 'FORBIDDEN'],
  ['an unknown tournament', { t: id(99) }, 'TOURNAMENT_NOT_FOUND'], ['a score below 0', { scoreA: -1 }, 'INVALID_MATCH_DATA'], ['no score', { scoreA: 'null' }, 'INVALID_MATCH_DATA'],
  ['no list at all', { athletes: null }, 'INVALID_MATCH_DATA'], ['one team twice', { b: C }, 'INVALID_MATCH_DATA'], ['a team not confirmed', { b: PENDING }, 'INVALID_TEAMS'],
  ['a team of another tournament', { b: OTHER }, 'INVALID_TEAMS'], ['a visitor', { role: 'anon' }, got => got.includes('permission denied')],
]) check(`refused: ${name}`, await record({ a: C, b: D, ...options }), want)
for (const [name, call] of [
  ['first_rank', `record_match_result_first_rank('${randomUUID()}', '${T}', '${C}', '${D}', 1, 0, '[]', 'football', '2027')`],
  ['once', `record_match_result_once('${randomUUID()}', '${T}', '${C}', '${D}', 1, 0, '[]')`], ['safely', `record_match_result_safely('${T}', '${C}', '${D}', 1, 0, '[]')`],
]) check(`the function under it is closed: ${name}`, await q(`select ${call}`, ORG, 'authenticated'), got => got.includes('permission denied'))
check('refusals wrote nothing', await count(), before)

const played = (athlete, goals, more = {}) => ({ teamId: A, result: 'win', ratingBefore: 1000, ratingAfter: 1016, ratingChange: 16, matchChange: 16, performanceBonus: 0, opponentRating: 1000, goals, ...athlete, ...more })
check('more named goals than the score', await record({ b: C, scoreA: 1, athletes: [played({ playerRankId: RANK }, 2)] }), 'GOALS_OVER_SCORE')
check('an athlete of another team', await record({ b: C, athletes: [played({ playerRankId: RANK }, 0, { teamId: C })] }), 'PLAYER_NOT_ACCEPTED_ON_TEAM_ROSTER')
const named = await record({ b: C, athletes: [played({ playerRankId: RANK }, 1), played({ athleteId: NEW }, 1)] })
check('a ranked athlete with no rating row and a new one', named, isId)
check('both are rated', await q("select string_agg(power_rating || ':' || matches_played || ':' || goals, ',') from player_ratings"), '1016:1:1,1016:1:1')
check('cancelling puts both back', `${await cancel(named)} ${await q("select string_agg(power_rating || ':' || matches_played, ',') from player_ratings")}`, '2 1000:0,1000:0')
check('a rank above the scale starts at its top', await record({ b: C, athletes: [played({ playerRankId: RANK_RICH }, 0, { ratingBefore: 3000, ratingAfter: 3000, ratingChange: 0 })] }), isId)

for (const [who, user] of [['the organizer', ORG], ['an account with a draft', USER], ['an admin', ADMIN]]) {
  for (const [table, sql] of [
    ['match_results', `insert into match_results (tournament_id, team_a_id, team_b_id, team_a_score, team_b_score) values ('${T}', '${A}', '${B}', 9, 0)`],
    ['player_ratings', 'update player_ratings set power_rating = 3000'], ['rating_events', 'delete from rating_events'], ['match_player_performances', 'delete from match_player_performances'],
  ]) check(`only the functions write ${table}: ${who}`, await q(sql, user, 'authenticated'), got => got.includes('permission denied'))
}
check('anyone still reads results', await q('select count(*) > 0 from match_results', null, 'anon'), 't')

load(`insert into tournament_fixtures (tournament_id, fixture_key, stage, round, home_team_id, away_team_id, created_by) values ('${T}', 'L1', 'league', 1, '${B}', '${D}', '${ORG}')`)
const linked = await record({ a: D, b: B })
check('a score alone fills its place in the draw', await q('select match_result_id from tournament_fixtures'), linked)
await cancel(linked)
check('and leaves it when cancelled', await q("select coalesce(match_result_id::text, 'empty') from tournament_fixtures"), 'empty')

// Everybody waits at the tournament's row and is let go together, so they really meet.
async function together(people, one) {
  const gate = spawn('psql', ['-qAt', '-d', 'd132', '-c', `begin; select 1 from tournaments where id = '${T}' for update; select pg_sleep(1.2); commit`], { stdio: 'ignore' })
  const opened = new Promise(done => gate.once('exit', done))
  await wait(300)
  const answers = await Promise.all(Array.from({ length: people }, (_, n) => one(n)))
  await opened
  return answers
}
const tally = async answers => `${answers.filter(isId).length} recorded, ${answers.filter(answer => answer === 'REPEAT_MATCH').length} asked, ${await count()} rows`
load('truncate match_results cascade')
check('12 people record one match at the same moment', await tally(await together(12, () => record({ a: C, b: D }))), '1 recorded, 11 asked, 1 rows')
const seen = await q('select id from match_results')
check('12 say "another match" about the same one', await tally(await together(12, () => record({ a: C, b: D, seen }))), '1 recorded, 11 asked, 2 rows')
load('truncate match_results cascade')
const once = randomUUID(), copies = await together(12, () => record({ a: C, b: D, request: once }))
check('12 copies of one request', `${new Set(copies).size} answer, ${await count()} rows`, '1 answer, 1 rows')
load('truncate match_results cascade')
const pairs = [[A, B], [A, C], [A, D], [B, C], [B, D], [C, D]]
check('6 different matches at the same moment', await tally(await together(6, n => record({ a: pairs[n][0], b: pairs[n][1] }))), '6 recorded, 0 asked, 6 rows')

load(`insert into tournaments (organizer_id, name) select '${ORG}', 'load' from generate_series(1, 2000);
insert into match_results (tournament_id, team_a_id, team_b_id, team_a_score, team_b_score, created_at) select t.id, '${A}', '${B}', 1, 0, now() - i * interval '1 hour' from tournaments t, generate_series(1, 100) i where t.name = 'load'; analyze match_results`)
const look = main.match(/select id into v_repeat ([\s\S]*?);/)[1].replace('p_tournament_id', "(select id from tournaments where name = 'load' limit 1)").replaceAll('p_team_a_id', `'${A}'`).replaceAll('p_team_b_id', `'${B}'`)
const plan = await q(`explain (analyze, costs off) select id ${look}`)
check('among 200,000 results the question uses the index', plan, got => got.includes('match_results_tournament_created_idx') && !got.includes('Seq Scan on match_results'))
console.log(`     ${plan.match(/Execution Time.*/)}`)

load(read('sql/132-score-only-results-down.sql')); load(read('sql/132-score-only-results-down.sql'))
check('after the rollback a result is recorded the older way', await q(`select record_match_result_once('${randomUUID()}', '${T}', '${A}', '${B}', 1, 0, '[]')`, ORG, 'authenticated'), isId)
load(main)
check('and 132 can be applied again', await record({ a: C, b: D, seen: await q(`select id from match_results where team_a_id = '${C}' and team_b_id = '${D}'`) }), isId)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
