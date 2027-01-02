// Sandbox only for SQL144, never Staging or Production. Twice, in an empty local database d144 (dropping an older one): once like
// Production (no self-tests, no consents, SQL107's my_profile_home), once like Staging (SQL96, SQL138, SQL130's). It loads the
// repository's own tables, gates and functions, tries who may save and read what, then rolls the file back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/144-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd144') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const refusal = sql => { try { load(sql); return 'applied' } catch (error) { return String(error.stderr).split('\n').find(line => line.includes('ERROR:'))?.split('ERROR:')[1].trim() } }
// One session: `user` is who is signed in, `role` is what the API connects as.
const q = (sql, user, role = user ? 'authenticated' : undefined) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd144', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`function public.${name}(`), start = sql.lastIndexOf('create', at); if (at < 0) throw new Error(name); return sql.slice(start, sql.indexOf('$$;', at) + 3) }
const tableOf = (file, name) => read(file).match(new RegExp(`create table if not exists public\\.${name}[\\s\\S]*?\\n\\);`))[0]
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}
const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [MUM, ADULT, TEEN, NODATE, COACH, EVE, LATER, ADMIN] = [1, 11, 12, 13, 14, 15, 16, 17].map(id)
const list = people => `'${people.join("','")}'`
const main = read('sql/144-young-health-records-v1.sql')
const LINKS = 'sql/21-guardian-links-v1.sql', ENDS = 'sql/136-guardian-link-end-v1.sql', TRAINING = 'sql/63-training-v1.sql', RUNS = 'sql/108-running-log-v1.sql'

for (const staging of [false, true]) {
  const like = staging ? 'Staging' : 'Production'
  console.log(`\nlike ${like}`)
  load('drop database if exists d144', 'postgres'); load('create database d144', 'postgres')
  load(read('sql/checks/132-sandbox-base.sql'))
  load(`alter table auth.users add column instance_id uuid default '00000000-0000-0000-0000-000000000000';
create index users_instance_id_email_idx on auth.users (instance_id, lower(email));
alter table profiles add column onboarding_persona text, add column full_name text;
alter table team_members add column invited_by uuid;
alter table athlete_profiles add column birth_date date, add column guardian_consent_at timestamptz, add column height_cm smallint, add column weight_kg numeric(5,2), add column current_team text,
  add column bio text, add column profile_image_url text, add column verification_level text, add column verified_at timestamptz, add column created_at timestamptz default now(), add column updated_at timestamptz,
  add primary key (user_id), alter column is_public set not null, alter column is_public set default false;
create table athlete_highlights (athlete_id uuid); create table athlete_videos (athlete_id uuid);
create table athlete_training_goals (athlete_id uuid primary key, goal text);
create function my_team_memberships(int) returns table (team_id uuid) language sql stable as 'select null::uuid where false';
${tableOf(LINKS, 'guardian_links')}
create function is_accepted_guardian_for(p uuid) returns boolean language sql stable security definer set search_path = '' as $$select exists (select 1 from public.guardian_links g where g.guardian_id = auth.uid() and g.athlete_id = p and g.status = 'accepted')$$;
${functionOf(LINKS, 'respond_guardian_link')}
${functionOf(LINKS, 'enforce_guardian_consent_for_public_profile')}
${functionOf(ENDS, 'request_guardian_link')}
${functionOf(ENDS, 'revoke_guardian_link')}
create trigger athlete_profiles_guardian_consent_guard before insert or update of is_public, birth_date on athlete_profiles for each row execute function enforce_guardian_consent_for_public_profile();
${functionOf(TRAINING, 'training_today')}
${tableOf(TRAINING, 'training_enrollments')}
${tableOf(TRAINING, 'training_checkins')}
alter table training_checkins add column seconds_trained int, add column effort smallint check (effort between 1 and 4);
alter table training_enrollments add column days_from date, add column kept_dates date[];
${functionOf('sql/58-athlete-private-columns-v1.sql', 'my_athlete_private')}
${functionOf('sql/106-athlete-weight-private-v1.sql', 'athlete_weight_kg').replace('public.is_team_staff(tm.team_id)', 'false')}
${functionOf(staging ? 'sql/130-training-days-change-v1.sql' : 'sql/107-my-profile-home-weight-v1.sql', 'my_profile_home')}
${tableOf(RUNS, 'run_logs')}
${tableOf(RUNS, 'run_goals')}
${functionOf(RUNS, 'add_my_run')}
${functionOf(RUNS, 'set_my_run_goal')}
grant usage on schema auth, public to anon, authenticated;
grant insert, update on athlete_profiles to authenticated;
grant select (user_id, display_name, sport, position, province, height_cm, current_team, bio, profile_image_url, is_public, verification_level, verified_at, created_at, updated_at) on athlete_profiles to anon, authenticated;
grant select on profiles, player_ranks, athlete_progress, athlete_highlights, athlete_videos, guardian_links, training_enrollments, training_checkins to authenticated;
grant insert, update on training_checkins, training_enrollments to authenticated;
revoke all on function request_guardian_link(text, boolean), revoke_guardian_link(uuid), respond_guardian_link(uuid, text) from public;
grant execute on function request_guardian_link(text, boolean), revoke_guardian_link(uuid), respond_guardian_link(uuid, text) to authenticated;
alter table run_logs enable row level security; alter table run_goals enable row level security; alter table athlete_profiles enable row level security;
create policy own_profile on athlete_profiles for all to authenticated using (user_id = auth.uid() or is_public or is_accepted_guardian_for(user_id)) with check (user_id = auth.uid());
create policy public_profile on athlete_profiles for select to anon using (is_public);
${read(RUNS).match(/create policy run_(logs|goals)_[\s\S]*?;/g).join('\n')}
grant select, insert, delete on run_logs to authenticated; grant select, insert, update on run_goals to authenticated;`)
  if (staging) {
    const TESTS = 'sql/96-athlete-self-tests-v1.sql'
    load(`${tableOf(TESTS, 'athlete_self_tests')}\n${functionOf(TESTS, 'record_my_self_test')}\ngrant select on athlete_self_tests to authenticated;`)
    load(read('sql/138-consent-purposes-v1.sql'))
  }
  load(read(staging ? 'sql/127-training-guardian-gate-v1.sql' : 'sql/128-training-guardian-gate-anywhere-v1.sql'))
  const people = [MUM, ADULT, TEEN, NODATE, COACH, EVE, LATER, ADMIN]
  load(`insert into auth.users (id, email) select who, 'u' || left(who::text, 8)::int || '@example.com' from unnest(array[${list(people)}]::uuid[]) who;
insert into profiles (id, role, onboarding_persona) select id, case id when '${ADMIN}' then 'admin' else 'user' end, case id when '${MUM}' then 'guardian' else 'athlete' end from auth.users;
insert into athlete_profiles (user_id, display_name, birth_date, height_cm, is_public) values ('${ADULT}', 'adult', '1990-01-01', 170, true),
  ('${TEEN}', 'teen', training_today() - interval '20 years' + interval '1 day', 160, false), ('${EVE}', 'eve', training_today() - interval '20 years', 171, false),
  ('${NODATE}', 'nodate', null, 155, false), ('${LATER}', 'later', '1995-05-05', 180, false);
insert into training_enrollments (id, athlete_id, program_id, weekdays, start_date) select user_id, user_id, 'prog-1', '{1}', '2026-01-01' from athlete_profiles;
insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, seconds_trained, effort) select user_id, user_id, '2026-01-05', 3, 600, 2 from athlete_profiles;
insert into run_logs (user_id, request_id, run_date, distance_m, duration_s) select who, gen_random_uuid(), '2026-01-06', 3000, 1200 from unnest(array[${list([ADULT, TEEN, NODATE, COACH, EVE, LATER])}]::uuid[]) who;
insert into run_goals (user_id, unit, target) select user_id, 'runs', 2 from run_logs;
${staging ? `insert into athlete_self_tests (athlete_id, test_key, value, test_date) select user_id, 'juggling', 20, '2026-01-07' from athlete_profiles;` : ''}`)

  const home = who => q(`select my_profile_home('football', '2026') -> 'athlete' ->> 'height_cm'`, who)
  const wasHome = await q('select prosrc from pg_proc where proname = \'my_profile_home\'')
  const before = load(`\\x\n${read('sql/144-young-health-records-precheck.sql')}`)
  console.log(before)
  check('the precheck is ready and counts what goes', ['needs_ok|t', 'already_there|f', 'home_reads_height|1', 'other_readers|', 'efforts|2', 'heights|2', 'runs|3', 'run_goals|3', `self_tests|${staging ? 2 : 0}`, 'profiles|5'].filter(line => !before.split('\n').includes(line)).join(), '')
  check('before it, a visitor reads the height of an open profile', await q(`select height_cm from athlete_profiles where user_id = '${ADULT}'`, null, 'anon'), '170')
  load(main); load(main)
  const after = load(`\\x\n${read('sql/144-young-health-records-postcheck.sql')}`)
  console.log(after)
  check('the postcheck', [`triggers|${staging ? 6 : 5}`, 'efforts|0', 'heights|0', 'runs|0', 'run_goals|0', 'self_tests|0', 'height_open|f', 'own_height|t', 'home_ok|t', 'terms_ready|t', 'signed_out_closed|t', 'profiles|5'].filter(line => !after.split('\n').includes(line)).join(), '')

  // What was there.
  const kept = who => q(`select coalesce(p.height_cm::text, '-') || ' ' || (select string_agg(coalesce(effort::text, '-') || '/' || drills_done || '/' || seconds_trained, ' ' order by session_date) from training_checkins c where c.athlete_id = p.user_id) || ' runs ' || (select count(1) from run_logs r where r.user_id = p.user_id) || '+' || (select count(1) from run_goals g where g.user_id = p.user_id)${staging ? ` || ' tests ' || (select count(1) from athlete_self_tests s where s.athlete_id = p.user_id)` : ''} from athlete_profiles p where user_id = '${who}'`)
  const some = staging ? ' tests 1' : '', none = staging ? ' tests 0' : ''
  check('the day before 20, and no birth date: gone, and the sessions with their minutes stay', `${await kept(TEEN)} | ${await kept(NODATE)}`, `- -/3/600 runs 0+0${none} | - -/3/600 runs 0+0${none}`)
  check('20 today, and an adult: nothing is lost', `${await kept(EVE)} | ${await kept(ADULT)}`, `171 2/3/600 runs 1+1${some} | 170 2/3/600 runs 1+1${some}`)

  // Saving.
  let day = 0
  const train = (who, effort = 3) => q(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${who}', '${who}', date '2026-02-01' + ${++day}, 3, ${effort}) returning coalesce(effort::text, 'saved without')`, who)
  const run = (who, as = who) => q(`insert into run_logs (user_id, request_id, run_date, distance_m, duration_s) values ('${who}', gen_random_uuid(), '2026-02-02', 3000, 1200)`, as)
  const addRun = who => q(`select length(add_my_run(gen_random_uuid(), '2026-02-03', 3000, 1200)::text)`, who)
  const height = (who, cm = 150) => q(`update athlete_profiles set height_cm = ${cm} where user_id = '${who}'`, who)
  const mine = who => q('select my_athlete_height()', who)
  check('a session is always saved; the effort only from 20', `${await train(TEEN)}, ${await train(NODATE)}, ${await train(EVE)}, ${await train(ADULT)}`, 'saved without, saved without, 3, 3')
  check('the height only from 20', `${await height(TEEN)}${await mine(TEEN)}-${await height(NODATE)}${await mine(NODATE)}-${await height(EVE)}${await mine(EVE)}`, '--150')
  check('a birth date and a height in one save count together', `${await q(`update athlete_profiles set birth_date = '1999-01-01', height_cm = 166 where user_id = '${NODATE}'`, NODATE)}${await mine(NODATE)} ${await q(`update athlete_profiles set birth_date = null, height_cm = 166 where user_id = '${NODATE}'`, NODATE)}${await mine(NODATE)}`, '166 ')
  check('a run: refused under 20, with no birth date and with no profile', `${await addRun(TEEN)} ${await addRun(NODATE)} ${await addRun(COACH)}`, 'HEALTH_RECORD_ADULTS_ONLY TRAINING_BIRTH_DATE_REQUIRED TRAINING_BIRTH_DATE_REQUIRED')
  const goal = who => q(`select set_my_run_goal('km', 10)`, who)
  check('a weekly running goal: the same', `${await goal(TEEN)} ${await goal(NODATE)} ${await goal(COACH)} ${await goal(ADULT)}`, 'HEALTH_RECORD_ADULTS_ONLY TRAINING_BIRTH_DATE_REQUIRED TRAINING_BIRTH_DATE_REQUIRED ')
  check('a run from 20', `${await addRun(EVE)} ${await addRun(ADULT)}`, '36 36')
  check('a run written for someone else is refused in the same words, whatever their age', `${await run(TEEN, ADULT) === await run(EVE, ADULT)} ${(await run(TEEN, ADULT)).includes('row-level security')}`, 'true true')
  if (staging) {
    const test = who => q(`select record_my_self_test('plank', 30) = training_today()`, who)
    check('a self-test: from 20', `${await test(TEEN)} ${await test(NODATE)} ${await test(EVE)}`, 'HEALTH_RECORD_ADULTS_ONLY TRAINING_BIRTH_DATE_REQUIRED t')
  }

  // A birth date put right.
  await q(`update athlete_profiles set birth_date = training_today() - interval '15 years' where user_id = '${LATER}'`, LATER)
  check('an adult date changed to a child\'s: the records go with it, the sessions stay', await kept(LATER), `- -/3/600 runs 0+0${none}`)

  // Who reads a height.
  const open = who => q(`select height_cm from athlete_profiles where user_id = '${ADULT}'`, who, who ? undefined : 'anon')
  check('nobody reads a height from a profile, its owner included', `${(await open()).includes('permission denied')} ${(await open(EVE)).includes('permission denied')} ${(await open(ADULT)).includes('permission denied')}`, 'true true true')
  check('the rest of an open profile is read as before', await q(`select display_name from athlete_profiles where user_id = '${ADULT}'`, null, 'anon'), 'adult')
  check('the athlete reads their own, here and on the home', `${await mine(ADULT)} ${await home(ADULT)}`, '170 170')
  check('someone without a profile, and a visitor', `${await mine(COACH)}|${(await q('select my_athlete_height()', null, 'anon')).includes('permission denied')}`, '|true')

  // Terms.
  const accept = (who, terms = '2026-10-08', privacy = '2026-12-15') => q(`select accept_terms('${terms}', '${privacy}')`, who)
  check('accepted once, and again: one row with the first time', `${await accept(TEEN)}${await q(`update terms_acceptances set accepted_at = '2026-12-31' where user_id = '${TEEN}'`)}${await accept(TEEN)}${await q('select count(1) || \' \' || min(accepted_at)::date from terms_acceptances', TEEN)}`, '1 2026-12-31')
  await accept(ADULT); await accept(TEEN, '2026-10-08', '2027-01-01')
  check('new words are a new row; each reads their own, an admin all', `${await q('select count(1) from terms_acceptances', TEEN)} ${await q('select count(1) from terms_acceptances', ADULT)} ${await q('select count(1) from terms_acceptances', MUM)} ${await q('select count(1) from terms_acceptances', ADMIN)}`, '2 1 0 3')
  check('a date to come, an old one, none, and a visitor are refused', `${await accept(TEEN, '2099-01-01')} ${await accept(TEEN, '2025-01-01')} ${await q('select accept_terms(null, null)', TEEN)} ${(await q(`select accept_terms('2026-10-08', '2026-12-15')`, null, 'anon')).includes('permission denied')}`, 'TERMS_VERSION_INVALID TERMS_VERSION_INVALID TERMS_VERSION_INVALID true')
  check('nobody writes, changes or removes a row directly', [await q(`insert into terms_acceptances values ('${MUM}', '2026-10-08', '2026-12-15')`, MUM), await q(`update terms_acceptances set accepted_at = now()`, TEEN), await q('delete from terms_acceptances', TEEN)].every(text => text.includes('permission denied')), true)
  load(`delete from auth.users where id = '${ADMIN}'`)

  if (staging) {
    // With a version of SQL138's consents on, effort and height are its to decide; a self-test and a run stay closed.
    const words = JSON.stringify(Object.fromEntries(['th', 'en'].map(lang => [lang, Object.fromEntries(['training', 'health', 'public'].map(purpose => [purpose, { title: 'words', body: 'words' }]))])))
    load(`insert into consent_versions (version, texts) values ('draft-1', '${words}'); select start_consent_version('draft-1');`)
    await q(`select request_guardian_link_with_consents('u12@example.com', 'draft-1', true, false)`, MUM)
    await q(`select respond_guardian_link((select id from guardian_links where athlete_id = '${TEEN}'), 'accepted')`, TEEN)
    check('a guardian\'s consent on: effort and height are kept under 20', `${await train(TEEN)} ${await height(TEEN, 161)}${await mine(TEEN)}`, '3 161')
    check('a run and a self-test are still refused', `${await addRun(TEEN)} ${await q(`select record_my_self_test('plank', 30)`, TEEN)}`, 'HEALTH_RECORD_ADULTS_ONLY HEALTH_RECORD_ADULTS_ONLY')
    await q(`update athlete_profiles set birth_date = birth_date + 400 where user_id = '${TEEN}'`, TEEN)
    check('another birth date under 20 leaves what the consent covers', `${await mine(TEEN)} ${await q(`select count(effort) from training_checkins where athlete_id = '${TEEN}'`)}`, '161 1')
    check('an adult without the consent: SQL138 still decides', `${await train(ADULT)}`, 'saved without')
    load('update consent_versions set active = false where active')
    check('switched off, the rule is this file\'s again', `${await train(TEEN)} ${await train(ADULT)}`, 'saved without 3')
    await height(ADULT, 170) // starting a version took it
  }

  // The same moment: a run is saved while the birth date changes to a child's.
  const many = Array.from({ length: 40 }, (_, n) => id(1000 + n))
  load(`insert into auth.users (id, email) select who, who || '@example.com' from unnest(array[${list(many)}]::uuid[]) who;
insert into athlete_profiles (user_id, birth_date) select unnest(array[${list(many)}]::uuid[]), '1990-01-01';
insert into training_enrollments (id, athlete_id, program_id, weekdays, start_date) select user_id, user_id, 'prog-1', '{1}', '2026-01-01' from athlete_profiles where user_id in (${list(many)});`)
  const slow = (sql, who) => q(`begin; ${sql}; select pg_sleep(0.04); commit;`, who)
  const moment = await Promise.all(many.flatMap(who => [
    slow(`select add_my_run(gen_random_uuid(), '2026-03-01', 3000, 1200)`, who),
    slow(`update athlete_profiles set birth_date = '2014-01-01', height_cm = 150 where user_id = '${who}'`, who),
    slow(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${who}', '${who}', '2026-03-01', 3, 4)`, who),
    slow(`select accept_terms('2026-10-08', '2026-12-15')`, who), slow(`select accept_terms('2026-10-08', '2026-12-15')`, who),
  ]))
  check('40 at once: every session is saved, and no run, effort or height stays', await q(`select (select count(1) from training_checkins where athlete_id in (${list(many)})) || ' ' || (select count(effort) from training_checkins where athlete_id in (${list(many)})) || ' ' || (select count(1) from run_logs where user_id in (${list(many)})) || ' ' || count(height_cm) from athlete_profiles where user_id in (${list(many)})`), '40 0 0 0')
  check('accepted twice at once: one row each, nobody refused, no deadlock', `${await q(`select count(1) from terms_acceptances where user_id in (${list(many)})`)} ${moment.filter(text => /deadlock|duplicate/.test(text)).length}`, '40 0')

  if (!staging) {
    // 100,000 athletes: a write reads one profile; the first run of this file empties them all.
    load(`set session_replication_role = replica;
insert into athlete_profiles (user_id, birth_date, height_cm) select md5(n::text)::uuid, date '2014-01-01', 150 from generate_series(1, 100000) n;
insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) select md5(n::text)::uuid, md5(n::text)::uuid, d, 3, 2 from generate_series(1, 100000) n, unnest(array[date '2026-01-01', date '2026-01-02']) d;
insert into auth.users (id) select md5(n::text)::uuid from generate_series(1, 100000) n;
insert into run_logs (user_id, request_id, run_date, distance_m, duration_s) select md5(n::text)::uuid, gen_random_uuid(), '2026-01-01', 3000, 1200 from generate_series(1, 100000) n; analyze;`)
    const ms = async (sql, who) => { const text = await q(`begin; explain (analyze, format json) ${sql}; rollback;`, who); return Number(text.match(/"Execution Time": ([\d.]+)/)?.[1] ?? NaN) }
    const times = [await ms(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${TEEN}', '${TEEN}', '2026-04-01', 3, 4)`, TEEN), await ms(`select add_my_run(gen_random_uuid(), '2026-04-01', 3000, 1200)`, ADULT), await ms(`select accept_terms('2026-10-08', '2026-12-15')`, EVE)]
    console.log(`among 100,000 athletes: a session ${times[0].toFixed(1)} ms, a run ${times[1].toFixed(1)} ms, accepting the terms ${times[2].toFixed(1)} ms`)
    check('each takes under 150 ms', times.every(time => time < 150), true)
    const from = Date.now(); load(main); const took = (Date.now() - from) / 1000
    console.log(`the file again with 100,000 heights, 200,000 efforts and 100,000 runs to delete: ${took.toFixed(1)} s, during which nobody saves`)
    check('and none of them is left', await q(`select (select count(effort) from training_checkins c join athlete_profiles p on p.user_id = c.athlete_id where not health_record_adult(p.birth_date)) || ' ' || (select count(height_cm) from athlete_profiles where not health_record_adult(birth_date)) || ' ' || (select count(1) from run_logs r join athlete_profiles p on p.user_id = r.user_id where not health_record_adult(p.birth_date))`), '0 0 0')
  } else {
    // SQL130 again brings back a my_profile_home that may no longer read the height: this file, run again, mends it.
    load(functionOf('sql/130-training-days-change-v1.sql', 'my_profile_home'))
    check('SQL130 run after this file breaks the home until this file is run again', `${(await home(ADULT)).includes('permission denied')} ${refusal(main)} ${await home(ADULT)}`, 'true applied 170')
  }

  // Rolled back.
  const down = read('sql/144-young-health-records-down.sql')
  load(down); load(down)
  check('after the rollback: as before, and who accepted what is still there', `${await train(TEEN)} ${await addRun(TEEN)} ${await q(`select height_cm from athlete_profiles where user_id = '${ADULT}'`, null, 'anon')} ${await q('select prosrc from pg_proc where proname = \'my_profile_home\'') === wasHome} ${await q('select count(1) > 40 from terms_acceptances')}`, '3 36 170 true t')
  load(main)
  check('and the file can be applied again', `${await train(TEEN)} ${await addRun(TEEN)}`, 'saved without HEALTH_RECORD_ADULTS_ONLY')
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
