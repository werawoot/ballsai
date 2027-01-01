// Sandbox only for SQL137 and SQL138, never Staging or Production. It makes an empty local database d138 (dropping an older
// one), loads 132-sandbox-base.sql and the repository's own guardian and training functions, and tries every way a consent is
// given, counts, is taken back and runs out; then it rolls both files back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/138-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd138') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const refusal = sql => { try { load(sql); return 'applied' } catch (error) { return String(error.stderr).split('\n').find(line => line.includes('ERROR:'))?.split('ERROR:')[1].trim() } }
// One session: `user` is who is signed in, `role` is what the API connects as.
const q = (sql, user, role = user ? 'authenticated' : undefined) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd138', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

const LINKS = 'sql/21-guardian-links-v1.sql', ENDS = 'sql/136-guardian-link-end-v1.sql', TRAINING = 'sql/63-training-v1.sql'
load('drop database if exists d138', 'postgres'); load('create database d138', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(`alter table auth.users add column instance_id uuid default '00000000-0000-0000-0000-000000000000';
create index users_instance_id_email_idx on auth.users (instance_id, lower(email));
alter table profiles add column onboarding_persona text;
alter table athlete_profiles add column birth_date date, add column guardian_consent_at timestamptz, add column height_cm smallint, add column weight_kg numeric(5,2),
  add primary key (user_id), alter column is_public set not null, alter column is_public set default false;
${read(LINKS).match(/create table if not exists public\.guardian_links[\s\S]*?\n\);/)[0]}
${functionOf(LINKS, 'respond_guardian_link')}
${functionOf(LINKS, 'enforce_guardian_consent_for_public_profile')}
${functionOf(ENDS, 'request_guardian_link')}
${functionOf(ENDS, 'revoke_guardian_link')}
create trigger athlete_profiles_guardian_consent_guard before insert or update of is_public, birth_date on athlete_profiles for each row execute function enforce_guardian_consent_for_public_profile();
${functionOf(TRAINING, 'training_today')}
${read(TRAINING).match(/create table if not exists public\.training_enrollments[\s\S]*?\n\);/)[0]}
${read(TRAINING).match(/create table if not exists public\.training_checkins[\s\S]*?\n\);/)[0]}
create index training_checkins_athlete_date_idx on training_checkins (athlete_id, session_date desc);
alter table training_checkins add column seconds_trained int, add column effort smallint check (effort between 1 and 4);
grant usage on schema auth, public to anon, authenticated;
revoke all on function request_guardian_link(text, boolean), revoke_guardian_link(uuid), respond_guardian_link(uuid, text) from public;
grant execute on function request_guardian_link(text, boolean), revoke_guardian_link(uuid), respond_guardian_link(uuid, text) to authenticated;
grant select, insert, update on guardian_links, athlete_profiles, training_checkins, training_enrollments to authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [MUM, DAD, STRANGER, ADULT, OPEN, CHILD, KID2, TEEN] = [1, 2, 3, 11, 12, 13, 14, 15].map(id)
const mail = who => `u${Number(who.slice(0, 8))}@example.com`
const list = people => `'${people.join("','")}'`
load(`insert into auth.users (id, email) select who, 'u' || left(who::text, 8)::int || '@example.com' from unnest(array[${list([MUM, DAD, STRANGER, ADULT, OPEN, CHILD, KID2, TEEN])}]::uuid[]) who;
insert into profiles (id, role, onboarding_persona) select id, 'user', case when id in (${list([MUM, DAD, STRANGER])}) then 'guardian' else 'athlete' end from auth.users;
insert into athlete_profiles (user_id, display_name, birth_date, height_cm, weight_kg, is_public) values
  ('${ADULT}', 'adult', '1990-01-01', 170, 70, false), ('${OPEN}', 'open', '1990-01-01', 180, null, true),
  ('${CHILD}', 'child', training_today() - interval '13 years', 150, 45, false), ('${KID2}', 'kid2', training_today() - interval '12 years', null, null, false),
  ('${TEEN}', 'teen', training_today() - interval '20 years' + interval '1 day', null, null, false);
insert into training_enrollments (id, athlete_id, program_id, weekdays, start_date) select user_id, user_id, 'prog-1', '{1}', '2026-01-01' from athlete_profiles;
insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) select user_id, user_id, '2026-01-05', 3, 2 from athlete_profiles;`)

// SQL137: the weight.
console.log(load(`\\x\n${read('sql/137-weight-not-kept-precheck.sql')}`))
load(read('sql/137-weight-not-kept-v1.sql')); load(read('sql/137-weight-not-kept-v1.sql'))
const light = load(`\\x\n${read('sql/137-weight-not-kept-postcheck.sql')}`)
console.log(light)
check('SQL137: no weight is left, and the profiles are', /weights\|0/.test(light) && /takes_none\|t/.test(light) && /profiles\|5/.test(light), true)
check('a page that still sends a weight is refused, and nothing else is', `${(await q(`update athlete_profiles set weight_kg = 50 where user_id = '${CHILD}'`, CHILD)).includes('athlete_profiles_weight_not_kept')} ${await q(`update athlete_profiles set height_cm = 151 where user_id = '${CHILD}' returning height_cm`, CHILD)}`, 'true 151')

// SQL138, applied and not started.
const main = read('sql/138-consent-purposes-v1.sql')
load(functionOf(LINKS, 'revoke_guardian_link'))
check('another version of a guardian function: refused', refusal(main).startsWith('SQL138: a guardian function'), true)
load(functionOf(ENDS, 'revoke_guardian_link'))
const before = load(`\\x\n${read('sql/138-consent-purposes-precheck.sql')}`)
console.log(before)
check('the precheck is ready', /needs_ok\|t/.test(before) && /already_there\|f/.test(before) && /request_guardian_link 9590e0bd, revoke_guardian_link fe795063/.test(before), true)
load(main); load(main)
const after = load(`\\x\n${read('sql/138-consent-purposes-postcheck.sql')}`)
console.log(after)
check('the postcheck', ['tables_closed|t', 'triggers|5', 'app_can_call|t', 'visitor_can_call|f', 'inside_can_call|f', 'old_request_works|t', 'active_version|', 'records|0', 'heights|3', 'efforts|5', 'public_profiles|1'].filter(line => !after.split('\n').includes(line)).join(), '')

const linkOf = (who, child) => q(`select id from guardian_links where guardian_id = '${who}' and athlete_id = '${child}'`)
const answer = async (who, child, status = 'accepted') => q(`select respond_guardian_link('${await linkOf(who, child)}', '${status}')`, child)
const end = async (who, child) => q(`select revoke_guardian_link('${await linkOf(who, child)}')`, who)
const profile = who => q(`select is_public || ' ' || coalesce(height_cm::text, '-') || ' ' || coalesce((select string_agg(coalesce(effort::text, '-'), '') from training_checkins c where c.athlete_id = p.user_id), '') from athlete_profiles p where user_id = '${who}'`)
const setPublic = (who, on = true) => q(`update athlete_profiles set is_public = ${on} where user_id = '${who}'`, who)
const setHeight = (who, cm = 160) => q(`update athlete_profiles set height_cm = ${cm} where user_id = '${who}'`, who)
let day = 0
const train = (who, effort = 3) => q(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${who}', '${who}', date '2026-02-01' + ${++day}, 3, ${effort}) returning coalesce(effort::text, 'saved without')`, who)
const ask = (who, child, health, open, version = 'draft-1') => q(`select request_guardian_link_with_consents('${mail(child)}', '${version}', ${health}, ${open})`, who)
const set = (who, child, purpose, given, version = 'draft-1') => q(`select set_consent('${child}', '${purpose}', ${given}, '${version}')`, who)
const form = async (who, people) => { const text = await q(`select consent_form(array[${list(people)}]::uuid[])`, who); return text ? JSON.parse(text) : null }
// Of the open consents of an athlete: purpose by who gave it.
const open = who => q(`select coalesce(string_agg(purpose || ':' || left(given_by::text, 8)::int, ' ' order by purpose, given_by), 'none') from consent_records where athlete_id = '${who}' and withdrawn_at is null`)

check('not started: a page is told there is nothing to ask', await form(MUM, [CHILD]), null)
check('not started: everything as before', `${await train(CHILD)} ${await setHeight(CHILD, 152)}${await profile(CHILD)}`, '3 false 152 23')
check('not started: a request with boxes, or a consent, is refused', `${await ask(MUM, CHILD, true, true)} ${await set(ADULT, ADULT, 'health', true)}`, 'CONSENT_TEXT_CHANGED CONSENT_NOT_OPEN')
await q(`select request_guardian_link('${mail(CHILD)}', true)`, MUM); await answer(MUM, CHILD)
check('not started: one box links, and opens the profile, as SQL21 has it', `${await setPublic(CHILD)}${await profile(CHILD)}`, 'true 152 23')
await q(`select request_guardian_link('${mail(ADULT)}', true)`, STRANGER); await answer(STRANGER, ADULT)

await q(`select request_guardian_link('${mail(KID2)}', true)`, STRANGER)

// Starting a version.
const words = blank => JSON.stringify(Object.fromEntries(['th', 'en'].map(lang => [lang, Object.fromEntries(['training', 'health', 'public'].map(purpose => [purpose, { title: `${lang} ${purpose}`, body: blank === purpose ? ' ' : 'words' }]))])))
load(`insert into consent_versions (version, texts) values ('draft-0', '${words('health')}'), ('draft-1', '${words()}'), ('draft-2', '${words()}')`)
check('words with a gap do not start', refusal(`select start_consent_version('draft-0')`), 'CONSENT_TEXT_MISSING')
check('nor a version nobody wrote', refusal(`select start_consent_version('draft-9')`), 'CONSENT_VERSION_NOT_FOUND')
check('nobody from the app starts one', `${(await q(`select start_consent_version('draft-1')`, ADULT)).includes('permission denied')} ${(await q('select texts from consent_versions', ADULT)).includes('permission denied')}`, 'true true')
load(`select start_consent_version('draft-1')`); load(`select start_consent_version('draft-1')`)
check('started: a child with one old box is private, without height or effort', await profile(CHILD), 'false - --')
check('a request without boxes that still waited has ended', `${await q(`select status from guardian_links where guardian_id = '${STRANGER}' and athlete_id = '${KID2}'`)} ${await q(`select count(1) from guardian_links where status = 'pending'`)}`, 'revoked 0')
check('and still linked', await q(`select status from guardian_links where athlete_id = '${CHILD}'`), 'accepted')
check('an adult who opened theirs stays open; the height and the effort go', `${await profile(OPEN)} | ${await profile(ADULT)}`, 'true - - | false - -')
check('the words that were shown cannot be changed or removed', `${refusal(`update consent_versions set texts = '{}' where version = 'draft-1'`)} ${refusal(`delete from consent_versions where version = 'draft-1'`)}`, 'CONSENT_VERSION_KEPT CONSENT_VERSION_KEPT')
check('a draft nobody saw can', refusal(`update consent_versions set texts = texts || '{"x":1}' where version = 'draft-2'; delete from consent_versions where version = 'draft-0'`), 'applied')
check('the request without boxes is closed', (await q(`select request_guardian_link('${mail(KID2)}', true)`, MUM)).includes('permission denied'), true)

// A guardian who was linked before gives the two others.
const first = await form(MUM, [CHILD, ADULT, KID2])
check('the page gets the words, and only the linked child', `${first.version} ${first.texts.th.health.title} ${JSON.stringify(first.people)}`, `draft-1 th health {"${CHILD}":{"adult":false,"health":false,"public":false}}`)
check('no consent: the session is saved without the effort, the height is not kept', `${await train(CHILD)} ${await setHeight(CHILD)}${await profile(CHILD)}`, 'saved without false - ---')
check('no consent: the child cannot open the profile', await setPublic(CHILD), 'PUBLIC_REQUIRES_CONSENT')
check('a child cannot give it', await set(CHILD, CHILD, 'health', true), 'CONSENT_NOT_ALLOWED')
check('nor a stranger', await set(STRANGER, CHILD, 'health', true), 'CONSENT_NOT_ALLOWED')
check('nor a visitor', (await q(`select set_consent('${CHILD}', 'health', true, 'draft-1')`, null, 'anon')).includes('permission denied'), true)
check('words that are not the ones shown now are refused', await set(MUM, CHILD, 'health', true, 'draft-2'), 'CONSENT_TEXT_CHANGED')
check('a purpose there is no box for is refused', await set(MUM, CHILD, 'adverts', true), 'CONSENT_INVALID')
await set(MUM, CHILD, 'health', true); await set(MUM, CHILD, 'health', true)
check('health given, twice: one record with its version and time', await q(`select count(1) || ' ' || min(version) || ' ' || bool_and(given_at > now() - interval '1 minute') from consent_records where athlete_id = '${CHILD}' and purpose = 'health'`), '1 draft-1 true')
check('now the effort and the height are kept, and the profile is still private', `${await train(CHILD)} ${await setHeight(CHILD)}${await profile(CHILD)} ${await setPublic(CHILD)}`, '3 false 160 ---3 PUBLIC_REQUIRES_CONSENT')
await set(MUM, CHILD, 'public', true)
check('public given: the child opens it; giving it opened nothing by itself', `${await profile(CHILD)} ${await setPublic(CHILD)}${await profile(CHILD)}`, 'false 160 ---3 true 160 ---3')
await set(MUM, CHILD, 'public', false)
check('public taken back: private at once, the health data stays', await profile(CHILD), 'false 160 ---3')
await set(MUM, CHILD, 'public', true); await setPublic(CHILD); await set(MUM, CHILD, 'health', false)
check('health taken back: deleted at once, and the profile stays open', `${await profile(CHILD)} ${await open(CHILD)}`, 'true - ---- public:1')
check('who took it back, and when, is kept', await q(`select count(1) from consent_records where athlete_id = '${CHILD}' and purpose = 'health' and withdrawn_by = '${MUM}' and withdrawn_at is not null`), '1')
await set(MUM, CHILD, 'health', true); await train(CHILD)
check('the child takes it back alone', `${await set(CHILD, CHILD, 'health', false)}${await open(CHILD)} ${await q(`select count(effort) from training_checkins where athlete_id = '${CHILD}'`)}`, 'public:1 0')

// Two guardians.
check('a second guardian asks with both boxes: nothing counts before the child accepts', `${(await ask(DAD, CHILD, true, true)).length} ${(await form(CHILD, [CHILD])).people[CHILD].health} ${await train(CHILD)}`, '36 false saved without')
await answer(DAD, CHILD)
check('accepted: it counts, and each has their own record', `${await train(CHILD)} ${await open(CHILD)}`, '3 health:2 public:1 public:2 training:2')
check('the link keeps the version', await q(`select consent_version from guardian_links where guardian_id = '${DAD}'`), 'draft-1')
await set(MUM, CHILD, 'public', false)
check('one of them takes public back: private, for both', `${(await profile(CHILD)).split(' ')[0]} ${await open(CHILD)} ${await setPublic(CHILD)}`, 'false health:2 training:2 PUBLIC_REQUIRES_CONSENT')
await set(MUM, CHILD, 'public', true); await setPublic(CHILD); await setHeight(CHILD)
await end(DAD, CHILD)
check('the one who gave health ends the link: health goes, what the other gave stays', `${(await profile(CHILD)).slice(0, 6)} ${await open(CHILD)}`, 'true - public:1')
await end(MUM, CHILD)
check('the last one ends the link: private, and nothing is open', `${(await profile(CHILD)).slice(0, 7)} ${await open(CHILD)}`, 'false - none')

// Requests that end in another way.
await ask(MUM, KID2, true, true)
check('asked again with other boxes: only the last boxes are open', `${(await ask(MUM, KID2, false, true)).length} ${await open(KID2)}`, '36 public:1 training:1')
await answer(MUM, KID2, 'declined')
check('declined: nothing is open', await open(KID2), 'none')
await ask(MUM, KID2, true, true); await end(MUM, KID2)
check('taken back before an answer: nothing is open', await open(KID2), 'none')
check('the words changed while the page was open: no link is made', `${await ask(DAD, KID2, true, true, 'draft-2')} ${await linkOf(DAD, KID2)}`, 'CONSENT_TEXT_CHANGED ')
check('the other refusals are as before', [await ask(ADULT, KID2, true, true), await ask(MUM, MUM, true, true), await q(`select request_guardian_link_with_consents('nobody@example.com', 'draft-1', true, true)`, MUM)].join(' '), 'GUARDIAN_ROLE_REQUIRED CANNOT_LINK_SELF ATHLETE_NOT_FOUND')

// From 20.
check('an adult without the consent: saved without', `${await train(ADULT)} ${await setHeight(ADULT)}${(await profile(ADULT)).slice(0, 7)}`, 'saved without false -')
check('a linked guardian gives nothing for an adult', `${await set(STRANGER, ADULT, 'health', true)} ${await set(STRANGER, ADULT, 'public', false)}`, 'CONSENT_NOT_ALLOWED CONSENT_NOT_ALLOWED')
await set(ADULT, ADULT, 'health', true)
check('the adult gives it alone', `${await train(ADULT)} ${await setHeight(ADULT)}${(await profile(ADULT)).slice(0, 9)}`, '3 false 160')
check('public is the switch of the profile, recorded with its version', `${await set(ADULT, ADULT, 'public', true)} ${await setPublic(ADULT)}${await open(ADULT)}`, 'CONSENT_NOT_ALLOWED health:11 public:11')
check('closing it takes it back', `${await setPublic(ADULT, false)}${await open(ADULT)} ${(await form(ADULT, [ADULT])).people[ADULT].public}`, 'health:11 false')
check('one saved open again and again is one record', `${await setPublic(ADULT)}${await setPublic(ADULT)}${await open(ADULT)}`, 'health:11 public:11')
check('a birth date changed to a child\'s while open is refused', await q(`update athlete_profiles set birth_date = training_today() - interval '12 years' where user_id = '${ADULT}'`, ADULT), 'PUBLIC_REQUIRES_CONSENT')
await setPublic(ADULT, false)
check('and while private, what they gave as an adult no longer counts', `${await q(`update athlete_profiles set birth_date = training_today() - interval '12 years' where user_id = '${ADULT}'`, ADULT)}${(await profile(ADULT)).slice(0, 7)} ${await q(`select count(effort) from training_checkins where athlete_id = '${ADULT}'`)} ${await train(ADULT)}`, 'false - 0 saved without')
check('with a guardian linked, a child does not become 20 by typing it', await q(`update athlete_profiles set birth_date = '1990-01-01' where user_id = '${ADULT}'`, ADULT), 'BIRTH_DATE_GUARDIAN_LINKED')
await q(`update athlete_profiles set birth_date = '1990-01-01' where user_id = '${ADULT}'`); await set(ADULT, ADULT, 'health', false)
check('the adult takes health back alone', await open(ADULT), 'none')
await ask(MUM, TEEN, true, true); await answer(MUM, TEEN); await setHeight(TEEN); await setPublic(TEEN)
check('the day before 20: the guardian\'s consent', `${await profile(TEEN)} ${await set(TEEN, TEEN, 'health', true)}`, 'true 160 - CONSENT_NOT_ALLOWED')
load(`alter table athlete_profiles disable trigger user; update athlete_profiles set birth_date = birth_date - 1 where user_id = '${TEEN}'; alter table athlete_profiles enable trigger user`)
check('the day they turn 20: nothing is lost, and from now on it is theirs', `${await profile(TEEN)} ${await train(TEEN)} ${await set(MUM, TEEN, 'health', false)} ${await set(TEEN, TEEN, 'health', false)}${(await profile(TEEN)).slice(0, 6)}`, 'true 160 - 3 CONSENT_NOT_ALLOWED true -')
await set(TEEN, TEEN, 'health', true); await setHeight(TEEN); await train(TEEN); await setPublic(TEEN)
await ask(DAD, TEEN, true, true); await answer(DAD, TEEN); await end(DAD, TEEN); await end(MUM, TEEN)
check('from 20 the guardians end their links: the profile stays open and nothing of the health data goes', `${await profile(TEEN)} ${await q(`select guardian_consent_at is null from athlete_profiles where user_id = '${TEEN}'`)}`, 'true 160 --3 t')
await ask(MUM, TEEN, true, true); await answer(MUM, TEEN)
check('closing the profile takes back the consent for it', `${await setPublic(TEEN, false)}${await open(TEEN)}`, 'health:15 training:1')
await ask(DAD, TEEN, true, true)
check('a guardian asks an adult with every box: only the first is kept, and the answer does not say why', await open(TEEN), 'health:15 training:1 training:2')

// Who reads the records.
for (const [who, role] of [[CHILD], [MUM], [null, 'anon']]) check(`nobody reads them directly (${role ?? who.slice(7, 8)})`, (await q('select 1 from consent_records', who, role)).includes('permission denied'), true)
check('nobody writes one', (await q(`insert into consent_records (athlete_id, given_by, purpose, version) values ('${CHILD}', '${CHILD}', 'health', 'draft-1')`, CHILD)).includes('permission denied'), true)

// New words.
load(`select start_consent_version('draft-2')`)
check('a new version: one is active, and earlier consents keep the words they were given for', `${await q(`select string_agg(version, ' ') from consent_versions where active`)} ${await open(TEEN)} ${await ask(MUM, CHILD, true, true)}`, 'draft-2 health:15 training:1 training:2 CONSENT_TEXT_CHANGED')

// The same moment.
const many = Array.from({ length: 40 }, (_, n) => id(1000 + n))
load(`insert into auth.users (id, email) select who, who || '@example.com' from unnest(array[${list(many)}]::uuid[]) who;
insert into athlete_profiles (user_id, birth_date) select unnest(array[${list(many)}]::uuid[]), training_today() - interval '13 years';
insert into training_enrollments (id, athlete_id, program_id, weekdays, start_date) select user_id, user_id, 'prog-1', '{1}', '2026-01-01' from athlete_profiles where user_id in (${list(many)});
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select g, who, 'accepted', now() from unnest(array[${list(many)}]::uuid[]) who, unnest(array['${MUM}', '${DAD}']::uuid[]) g;
insert into consent_records (athlete_id, given_by, purpose, version) select who, '${MUM}', p, 'draft-2' from unnest(array[${list(many)}]::uuid[]) who, unnest(array['health', 'public']) p;`)
const slow = (sql, who) => q(`begin; ${sql}; select pg_sleep(0.04); commit;`, who)
const moment = await Promise.all(many.flatMap(child => [
  slow(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${child}', '${child}', '2026-03-01', 3, 4)`, child),
  slow(`select set_consent('${child}', 'health', false)`, MUM),
  slow(`update athlete_profiles set height_cm = 150, is_public = true where user_id = '${child}'`, child),
  slow(`select set_consent('${child}', 'public', false)`, DAD),
]))
check('40 children train and open their profile while it is taken back: every session is saved', await q(`select count(1) from training_checkins where athlete_id in (${list(many)})`), '40')
check('no effort, no height and no open profile is left behind', await q(`select (select count(effort) from training_checkins where athlete_id in (${list(many)})) || ' ' || count(height_cm) || ' ' || count(1) filter (where is_public) from athlete_profiles where user_id in (${list(many)})`), '0 0 0')
check('nobody meets a deadlock', String(moment.filter(text => text.includes('deadlock')).length), '0')
const both = await Promise.all(many.flatMap(child => [set(MUM, child, 'health', true, 'draft-2'), set(MUM, child, 'health', true, 'draft-2'), set(DAD, child, 'health', true, 'draft-2')]))
check('given by two at once, one of them twice: nobody is refused, one record each', `${both.filter(Boolean).length} ${await q(`select count(1) || ' ' || max(n) from (select count(1) n from consent_records where athlete_id in (${list(many)}) and purpose = 'health' and withdrawn_at is null group by athlete_id, given_by) s`)}`, '0 80 1')

// 100,000 athletes with two records each, and a thousand sessions for one of them.
load(`set session_replication_role = replica;
insert into athlete_profiles (user_id, birth_date) select md5(n::text)::uuid, date '2014-01-01' from generate_series(1, 100000) n;
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select md5('g' || n)::uuid, md5(n::text)::uuid, 'accepted', now() from generate_series(1, 100000) n;
insert into consent_records (athlete_id, given_by, purpose, version) select md5(n::text)::uuid, md5('g' || n)::uuid, p, 'draft-2' from generate_series(1, 100000) n, unnest(array['health', 'public']) p;
insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) select '${many[0]}', '${many[0]}', date '2020-01-01' + n, 3, 2 from generate_series(1, 1000) n; analyze;`)
const ms = async (sql, who) => { const text = await q(`begin; explain (analyze, format json) ${sql}; rollback;`, who); return Number(text.match(/"Execution Time": ([\d.]+)/)?.[1] ?? NaN) }
const insert = await ms(`insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) values ('${many[1]}', '${many[1]}', '2026-04-01', 3, 4)`, many[1])
const shown = await ms(`select consent_form(array[${list(many)}]::uuid[])`, MUM)
const back = await ms(`select set_consent('${many[0]}', 'health', false)`, MUM)
console.log(`among 100,000 athletes: a session ${insert.toFixed(1)} ms, the form for 40 children ${shown.toFixed(1)} ms, taking back with 1,000 sessions ${back.toFixed(1)} ms`)
// Starting a version, and switching it off: all of 100,000 heights and 200,000 efforts, none of them covered.
load(`set session_replication_role = replica;
update consent_records set withdrawn_at = now() where withdrawn_at is null;
update athlete_profiles set height_cm = 150;
insert into training_checkins (enrollment_id, athlete_id, session_date, drills_done, effort) select md5(n::text)::uuid, md5(n::text)::uuid, d, 3, 2 from generate_series(1, 100000) n, unnest(array[date '2026-01-01', date '2026-01-02']) d; analyze;`)
const from = Date.now()
load(`select start_consent_version('draft-2')`)
const took = Date.now() - from
console.log(`starting a version with 100,000 heights and 200,000 efforts to delete: ${(took / 1000).toFixed(1)} s, during which nobody saves`)
check('a start leaves none of them', await q(`select (select count(effort) from training_checkins) || ' ' || count(height_cm) from athlete_profiles`), '0 0')
load(`update consent_versions set active = false where active; grant execute on function request_guardian_link(text, boolean) to authenticated`)
check('switched off by hand, it is as before any version', `${await q('select consent_form(null) is null', MUM)} ${(await q(`select request_guardian_link('${mail(KID2)}', true)`, MUM)).includes('permission')}`, 't false')
load(`select start_consent_version('draft-2')`)
check('each takes under 150 ms', insert < 150 && shown < 150 && back < 150, true)

// Rolled back.
const down = read('sql/138-consent-purposes-down.sql')
check('the rollback stops while there is a consent on record', refusal(down), 'SQL138 down: consent_records is not empty')
load('truncate consent_records'); load(down); load(down)
check('after it nothing of SQL138 is left, and the one box works again', `${await q(`select count(1) from pg_proc where proname like '%consent%' and proname <> 'enforce_guardian_consent_for_public_profile'`)} ${await q(`select to_regclass('consent_versions') is null`)} ${await train(KID2)} ${(await q(`select request_guardian_link('${mail(KID2)}', true)`, MUM)).length}`, '0 t 3 36')
load(read('sql/137-weight-not-kept-down.sql'))
check('after the rollback of SQL137 a weight can be saved again', await q(`update athlete_profiles set weight_kg = 50 where user_id = '${CHILD}' returning weight_kg`, CHILD), '50.00')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
