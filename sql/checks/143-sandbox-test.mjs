// Sandbox only for SQL143, never Staging or Production. It makes an empty local database d143 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own rating tables, reading rules and SQL135, applies 143 twice, tries who reads an
// athlete's numbers, times the ranking and the coach's page at a hundred times the rows, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/143-sandbox-test.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd143') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = error;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const attempt = sql => { try { return load(sql) } catch (error) { return String(error.stderr).split('ERROR:')[1]?.split('\n')[0].trim() } }
const as = (user, sql) => attempt(`${user ? `set request.jwt.claim.sub = '${user}';` : ''} set role ${user ? 'authenticated' : 'anon'}; ${sql}`)
const functionOf = (file, name) => { const sql = read(file), at = sql.search(new RegExp(`create (or replace )?function public\\.${name}\\(`)); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
const policyOf = (file, name) => { const found = read(file).match(new RegExp(`create policy "?${name}"?[\\s\\S]*?;`)); if (!found) throw new Error(name); return found[0] }
let passed = 0, failed = 0
const check = (name, got, want) => { const ok = got === want; if (ok) passed += 1; else failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`) }
const main = read('sql/143-match-stats-follow-profile-v1.sql')
const post = () => load(read('sql/143-match-stats-follow-profile-postcheck.sql'))

load('drop database if exists d143', 'postgres'); load('create database d143', 'postgres')
load(read('sql/checks/132-sandbox-base.sql')); load(read('sql/ballsai-rating-v1.sql'))
load(`alter table athlete_profiles add column birth_date date, add primary key (user_id);
alter table player_ranks add column hidden_by_admin boolean not null default false, add column profile_private boolean not null default false;
alter table team_members add column invited_by uuid;
create table guardian_links (guardian_id uuid, athlete_id uuid, status text, consent_at timestamptz); create index on guardian_links (guardian_id);
create table team_staff (team_id uuid, user_id uuid, status text); create index on team_staff (team_id, user_id);
create index on team_members (athlete_id, status); create index on team_members (team_id, status);
create index on match_player_performances (match_result_id); create index on match_player_performances (team_id);
create index on rating_events (player_rating_id, created_at desc); create index on player_ratings (player_id, sport, season);
create table data_provenance (id uuid primary key default gen_random_uuid(), subject_type text, subject_id uuid, verification_level text, verified_at timestamptz);
create table player_rank_history (id bigserial primary key, player_rank_id uuid, pts int);
-- As on the real projects, where an organizer no longer writes these tables directly.
drop policy "player_ratings_admin_write" on player_ratings; drop policy "rating_events_admin_write" on rating_events;
drop policy if exists "match_player_performances_organizer_write" on match_player_performances;
${functionOf('sql/21-guardian-links-v1.sql', 'is_accepted_guardian_for')}
${functionOf('sql/75-team-staff-v1.sql', 'is_team_assistant')}
${functionOf('sql/75-team-staff-v1.sql', 'is_team_staff')}
${functionOf('sql/31-data-trust-foundation-v1.sql', 'can_view_verification_event_subject')}
${['player_ranks', 'athlete_profiles', 'team_members', 'guardian_links', 'data_provenance', 'player_rank_history'].map(table => `alter table ${table} enable row level security;`).join('\n')}
${policyOf('sql/135-ranking-follows-profile-v1.sql', 'player_ranks_select_public')}
${policyOf('sql/135-ranking-follows-profile-v1.sql', 'player_ranks_select_signed_in')}
${policyOf('sql/75-team-staff-v1.sql', 'team_members_select_staff')}
${policyOf('sql/31-data-trust-foundation-v1.sql', 'data_provenance_public_accepted')}
create policy links on guardian_links for select to authenticated using (guardian_id = (select auth.uid()) or athlete_id = (select auth.uid()));
create policy members on team_members for select to authenticated using (athlete_id = (select auth.uid()) or invited_by = (select auth.uid()) or (select is_admin()));
create policy profiles_read on athlete_profiles for select to anon, authenticated using (is_public or user_id = (select auth.uid()) or (select is_admin()) or (select is_accepted_guardian_for(user_id)));
create policy "Anyone can read player_rank_history" on player_rank_history for select using (true);
${functionOf('sql/58-athlete-private-columns-v1.sql', 'public_athlete_age')}
${read('sql/58-athlete-private-columns-v1.sql').match(/create or replace view public\.public_athlete_rankings[\s\S]*?;/)[0]}
grant usage on schema auth, public to anon, authenticated; grant select on all tables in schema public to anon, authenticated;
revoke select on guardian_links, team_members, team_staff from anon;
revoke execute on function can_view_verification_event_subject(text, uuid), is_team_staff(uuid), is_accepted_guardian_for(uuid) from public;
grant execute on function can_view_verification_event_subject(text, uuid), is_team_staff(uuid) to authenticated; grant execute on function is_accepted_guardian_for(uuid) to anon, authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [ADMIN, GUARD, PENDING, OTHER, COACH, HELPER, COACH2, MATE, OPEN, CLOSED, LEFT] = [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13].map(id)
const [CUP, TEAM, TEAM2, MATCH] = [51, 52, 53, 54].map(id)
const people = [ADMIN, GUARD, PENDING, OTHER, COACH, HELPER, COACH2, MATE, OPEN, CLOSED, LEFT]
const at = (who, add) => id(Number(who.slice(0, 8)) + add)
load(`insert into auth.users (id) select unnest(array['${people.join("','")}']::uuid[]);
insert into profiles select id, case when id = '${ADMIN}' then 'admin' else 'user' end from auth.users;
insert into tournaments (id, name) values ('${CUP}', 'cup');
insert into teams (id, tournament_id, name, created_by) values ('${TEAM}', '${CUP}', 'a', '${COACH}'), ('${TEAM2}', '${CUP}', 'b', '${COACH2}');
insert into team_staff values ('${TEAM}', '${HELPER}', 'accepted');
insert into team_members (team_id, athlete_id, status, invited_by) values ('${TEAM}', '${OPEN}', 'accepted', '${COACH}'), ('${TEAM}', '${CLOSED}', 'accepted', '${COACH}'), ('${TEAM}', '${MATE}', 'accepted', '${COACH}'), ('${TEAM}', '${LEFT}', 'removed', '${COACH}');
insert into guardian_links values ('${GUARD}', '${CLOSED}', 'accepted', now()), ('${PENDING}', '${CLOSED}', 'pending', now());
insert into match_results (id, tournament_id, team_a_id, team_b_id, team_a_score, team_b_score) values ('${MATCH}', '${CUP}', '${TEAM}', '${TEAM2}', 1, 0);
${[[OPEN, true], [CLOSED, false], [LEFT, false]].map(([who, open]) => `insert into athlete_profiles (user_id, sport, is_public) values ('${who}', 'football', ${open});
insert into player_ranks (id, player_id, player_name, sport, season, pts, profile_private) values ('${at(who, 100)}', '${who}', 'n', 'football', '2027', 1000, ${!open});
insert into player_ratings (id, player_id, player_rank_id, sport, season, goals) values ('${at(who, 200)}', '${who}', '${at(who, 100)}', 'football', '2027', 2);
insert into rating_events (player_rating_id, sport, match_id, result, rating_before, rating_after, rating_change, match_change) values ('${at(who, 200)}', 'football', '${MATCH}', 'win', 1000, 1010, 10, 10);
insert into match_player_performances (match_result_id, player_rank_id, team_id, result, rating_before, rating_after, rating_change) values ('${MATCH}', '${at(who, 100)}', '${TEAM}', 'win', 1000, 1010, 10);
insert into player_rank_history (player_rank_id, pts) values ('${at(who, 100)}', 1000);
insert into data_provenance (subject_type, subject_id, verification_level, verified_at) values ('athlete_profile', '${who}', 'coach_verified', now()), ('player_rank', '${at(who, 100)}', 'performance_verified', now());`).join('\n')}`)

// What a reader gets of one athlete: rating, match by match, in the match, old history, record on the profile, record on the rank.
const sees = (who, user) => as(user, `select (select count(1) from player_ratings where player_id = '${who}') || ' ' || (select count(1) from rating_events where player_rating_id = '${at(who, 200)}')
  || ' ' || (select count(1) from match_player_performances where player_rank_id = '${at(who, 100)}') || ' ' || (select count(1) from player_rank_history where player_rank_id = '${at(who, 100)}')
  || ' ' || (select count(1) from data_provenance where subject_id = '${who}') || ' ' || (select count(1) from data_provenance where subject_id = '${at(who, 100)}')`)
console.log(load(read('sql/143-match-stats-follow-profile-precheck.sql')))
check("before: open to everyone", sees(CLOSED, null), '1 1 1 1 1 1')
load('create policy odd on player_ratings for select using (true)')
check('another rule stops it', attempt(main), "SQL143: another policy decides who reads an athlete's numbers")
check('and nothing changed', sees(CLOSED, null), '1 1 1 1 1 1')
load('drop policy odd on player_ratings; alter table player_rank_history disable row level security')
check('a table without row security stops it', attempt(main), 'SQL143: row security is switched off on one of these tables')
load('alter table player_rank_history enable row level security'); load(main); load(main)
console.log(post())
check('postcheck: no open rule, 7 rules, staff only, the same rows', post().replace(/\|[0-9a-f]{8}\|/, '|fp|'), '0|0|7|fp|t|f|3|3|3|6')

check('a public athlete, a visitor', sees(OPEN, null), '1 1 1 1 1 0')
check('a public athlete, a signed-in stranger', sees(OPEN, OTHER), '1 1 1 1 1 0')
for (const [name, user] of [['a visitor', null], ['a signed-in stranger', OTHER], ['a team mate', MATE], ['the other team\'s coach', COACH2], ['a guardian not accepted', PENDING]]) check(`a closed profile, ${name}`, sees(CLOSED, user), '0 0 0 0 0 0')
check('a closed profile, the athlete', sees(CLOSED, CLOSED), '1 1 1 1 1 1')
check('a closed profile, the accepted guardian', sees(CLOSED, GUARD), '1 1 1 1 1 0')
check('a closed profile, an admin', sees(CLOSED, ADMIN), '1 1 1 1 1 1')
check('the coach: what was recorded in the match only', sees(CLOSED, COACH), '0 0 1 0 0 0')
check('an assistant coach: the same', sees(CLOSED, HELPER), '0 0 1 0 0 0')
const whose = (user, team = TEAM) => as(user, `select string_agg(right(split_part(player_id::text, '-', 1), 2), ',' order by player_id) from team_match_athletes('${team}')`)
check('the coach and the assistant know whose they are, present members only', `${whose(COACH)} ${whose(HELPER)}`, '11,12 11,12')
check('nobody else does', [OTHER, MATE, COACH2, CLOSED, GUARD].map(user => whose(user)).join(''), '')
check('a visitor cannot ask', whose(null), 'permission denied for function team_match_athletes')
check('somebody who left the team: the match only', sees(LEFT, COACH), '0 0 1 0 0 0')
load(`update player_ranks set profile_private = false where player_id = '${CLOSED}'; update athlete_profiles set is_public = true where user_id = '${CLOSED}'`)
check('the profile opens: shown', sees(CLOSED, null), '1 1 1 1 1 0')
load(`update player_ranks set hidden_by_admin = true where player_id = '${CLOSED}'`)
check('an admin hides it: the numbers go too', sees(CLOSED, null).slice(0, 7), '0 0 0 0')
load(`update player_ranks set hidden_by_admin = false, profile_private = true where player_id = '${CLOSED}'; update athlete_profiles set is_public = false where user_id = '${CLOSED}'`)
check('the score of the match stays public', as(null, 'select count(1) from match_results'), '1')
check('nobody writes', as(OTHER, 'delete from player_ratings').includes('permission denied') ? 'refused' : 'done', 'refused')

// A hundred times the rows: 50,000 athletes, half of them closed, in 2,500 teams.
load(`set session_replication_role = replica;
insert into profiles select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, 'user' from generate_series(1, 50000) n;
insert into athlete_profiles (user_id, sport, is_public) select id, 'football', right(id::text, 1) in ('1', '3', '5', '7', '9') from profiles where id::text like '%-9000-%';
insert into player_ranks (id, player_id, player_name, sport, season, pts, profile_private) select ('00000000-0000-4000-a000-' || right(user_id::text, 12))::uuid, user_id, 'n', 'football', '2027', 1000 + right(user_id::text, 4)::int % 900, not is_public from athlete_profiles where user_id::text like '%-9000-%';
insert into player_ratings (player_id, player_rank_id, sport, season, goals, mvps) select player_id, id, sport, season, right(id::text, 2)::int, 0 from player_ranks where id::text like '%-a000-%';
insert into rating_events (player_rating_id, sport, result, rating_before, rating_after, rating_change, match_change) select id, 'football', 'win', 1, 1, 0, 0 from player_ratings, generate_series(1, 4) where player_rank_id::text like '%-a000-%';
insert into teams (id, tournament_id, name, created_by) values ('00000000-0000-4000-b000-000000000001', '${CUP}', 'big', '${COACH2}');
insert into team_members (team_id, athlete_id, status, invited_by) select ('00000000-0000-4000-b000-' || lpad((right(id::text, 12)::int % 2500)::text, 12, '0'))::uuid, id, 'accepted', '${COACH2}' from profiles where id::text like '%-9000-%';
insert into match_player_performances (match_result_id, player_rank_id, team_id, result, rating_before, rating_after, rating_change) select gen_random_uuid(), id, '${TEAM}', 'win', 1, 1, 0 from player_ranks where id::text like '%-a000-%' limit 20000;
analyze;`)
const ms = (user, sql) => { const plan = as(user, `select 1 from pg_sleep(0); explain (analyze, timing off) ${sql}`); const found = plan?.match(/Execution Time: ([\d.]+)/); if (!found) throw new Error(plan); return Number(found[1]) }
const mvp = `select * from public_athlete_rankings where sport = 'football' and season = '2027' order by mvps desc, goals desc, pts desc, id limit 50`
const squad = Array.from({ length: 20 }, (_, n) => `'00000000-0000-4000-a000-${String(1 + n * 2500).padStart(12, '0')}'`).join(', ')
const squadRatings = `select * from team_match_athletes('00000000-0000-4000-b000-000000000001')`
load(`insert into match_player_performances (match_result_id, player_rank_id, team_id, result, rating_before, rating_after, rating_change) select '${MATCH}', r, '00000000-0000-4000-b000-000000000001', 'win', 1, 1, 0 from unnest(array[${squad}]::uuid[]) r, generate_series(1, 30)`)
check('a coach finds every one of a squad of 20, closed or not', as(COACH2, `select count(1) from (${squadRatings}) x`), '20')
const pages = {
  'the MVP list of /ranking, a visitor': [null, mvp, 1500],
  'the MVP list of /ranking, signed in': [OTHER, mvp, 1500],
  'one athlete\'s season': [null, `select * from player_ratings where player_rank_id = '00000000-0000-4000-a000-000000000001'`, 50],
  'match by match': [null, `select e.* from rating_events e where e.player_rating_id = (select id from player_ratings where player_rank_id = '00000000-0000-4000-a000-000000000001') order by created_at desc limit 10`, 50],
  'the coach\'s squad of 20': [COACH2, squadRatings, 50],
  'a stranger asks for everything, 200 rows': [OTHER, 'select * from player_ratings limit 200', 300],
}
const timed = () => Object.fromEntries(Object.entries(pages).map(([name, [user, sql]]) => [name, Math.min(ms(user, sql), ms(user, sql))]))
const withRule = timed()
load(read('sql/143-match-stats-follow-profile-down.sql'))
check('after the rollback: as before', sees(CLOSED, null), '1 1 1 0 1 1')
// The staff function is new, so only the old read of the same squad is there to compare with.
pages['the coach\'s squad of 20'][1] = `select player_rank_id, player_id from player_ratings where player_rank_id in (${squad})`
const before = timed()
for (const [name, [, , limit]] of Object.entries(pages)) check(`${name}: ${before[name]} ms before, ${withRule[name]} ms now`, withRule[name] < limit ? 'ok' : 'slow', 'ok')
load(main)
check('and forward again', sees(CLOSED, null), '0 0 0 0 0 0')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
