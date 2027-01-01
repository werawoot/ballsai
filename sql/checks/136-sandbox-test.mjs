// Sandbox only for SQL136, never Staging or Production. It makes an empty local database d136 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own guardian functions, shows what SQL136 is for, applies it twice, tries every
// way a link starts and ends, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/136-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd136') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}` }).toString().trim()
// One session: `user` is who is signed in, `role` is what the API connects as.
const q = (sql, user, role = user ? 'authenticated' : undefined) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd136', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

const LINKS = 'sql/21-guardian-links-v1.sql'
load('drop database if exists d136', 'postgres'); load('create database d136', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(`alter table auth.users add column instance_id uuid default '00000000-0000-0000-0000-000000000000';
create index users_instance_id_email_idx on auth.users (instance_id, lower(email));
alter table profiles add column onboarding_persona text;
alter table athlete_profiles add column birth_date date, add column guardian_consent_at timestamptz, add primary key (user_id), alter column is_public set not null, alter column is_public set default false;
${read(LINKS).match(/create table if not exists public\.guardian_links[\s\S]*?\n\);/)[0]}
${read(LINKS).match(/create index if not exists guardian_links_guardian_status_idx[\s\S]*?create index[\s\S]*?;/)[0]}
${['request_guardian_link', 'respond_guardian_link', 'revoke_guardian_link', 'enforce_guardian_consent_for_public_profile'].map(name => functionOf(LINKS, name)).join('\n')}
create trigger athlete_profiles_guardian_consent_guard before insert or update of is_public, birth_date on athlete_profiles for each row execute function enforce_guardian_consent_for_public_profile();
${read(LINKS).match(/revoke all on function public\.request_guardian_link[\s\S]*?revoke_guardian_link\(uuid\) to authenticated;/)[0]}
grant usage on schema auth, public to anon, authenticated;
revoke all on guardian_links from anon, authenticated;
grant select on guardian_links to authenticated;
grant select, update on athlete_profiles to authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [MUM, DAD, STRANGER, NOROLE, ADULT, CHILD, NOPROFILE] = [1, 2, 3, 4, 11, 12, 13].map(id)
const mail = who => `u${Number(who.slice(0, 8))}@example.com`
load(`insert into auth.users (id, email) select who, 'u' || left(who::text, 8)::int || '@example.com' from unnest(array['${[MUM, DAD, STRANGER, NOROLE, ADULT, CHILD, NOPROFILE].join("','")}']::uuid[]) who;
insert into profiles (id, role, onboarding_persona) select id, 'user', case when id = any (array['${[MUM, DAD, STRANGER].join("','")}']::uuid[]) then 'guardian' else 'athlete' end from auth.users;
insert into athlete_profiles (user_id, display_name, birth_date, is_public) values ('${ADULT}', 'adult', '1990-01-01', true), ('${CHILD}', 'child', current_date - interval '13 years', false);`)

const ask = (who, child, email = mail(child)) => q(`select request_guardian_link('${email}', true)`, who)
const answer = async (who, child, status = 'accepted') => q(`select respond_guardian_link('${await linkOf(who, child)}', '${status}')`, child)
const end = async (who, child, as = who) => q(`select revoke_guardian_link('${await linkOf(who, child)}')`, as)
const linkOf = (who, child) => q(`select id from guardian_links where guardian_id = '${who}' and athlete_id = '${child}'`)
const statusOf = (who, child) => q(`select status from guardian_links where guardian_id = '${who}' and athlete_id = '${child}'`)
const setPublic = (who, on = true) => q(`update athlete_profiles set is_public = ${on} where user_id = '${who}'`, who)
// "public consent": is the profile public, and is a consent recorded.
const profile = who => q(`select is_public || ' ' || (guardian_consent_at is not null) from athlete_profiles where user_id = '${who}'`)
const link = async (who, child) => { await ask(who, child); return answer(who, child) }

// What it is for.
await ask(STRANGER, ADULT); await end(STRANGER, ADULT)
check('before SQL136: case 1, the profile', await profile(ADULT), 'false false')
await link(MUM, CHILD); await ask(MUM, CHILD)
check('before SQL136: case 2, the link', await statusOf(MUM, CHILD), 'pending')
load(`truncate guardian_links; truncate notifications; update athlete_profiles set is_public = user_id = '${ADULT}', guardian_consent_at = null;`)

const before = load(`\\x\n${read('sql/136-guardian-link-end-precheck.sql')}`)
console.log(before)
check('the precheck is ready', /needs_ok\|t/.test(before) && /email_index\|t/.test(before) && /other_instances\|0/.test(before) && /minors_without_consent\|0/.test(before) && /already_there\|f/.test(before), true)
const main = read('sql/136-guardian-link-end-v1.sql')
// It stops when what it finds is not what it was written for.
const refusal = () => { try { load(main); return 'applied' } catch (error) { return String(error.stderr).split('\n').find(line => line.includes('ERROR:'))?.split('ERROR:')[1].trim() } }
const kid = `'${CHILD}'`
load(`alter table athlete_profiles disable trigger athlete_profiles_guardian_consent_guard; update athlete_profiles set is_public = true where user_id = ${kid};`)
check('without the consent guard: refused', refusal().startsWith('SQL136 needs SQL21 and the consent guard'), true)
load('alter table athlete_profiles enable trigger athlete_profiles_guardian_consent_guard')
check('a public child with no accepted guardian: refused', refusal().startsWith('SQL136: a public profile of somebody under 20'), true)
load(`update athlete_profiles set is_public = false where user_id = ${kid}; update auth.users set instance_id = null where id = ${kid}`)
check('an account of another instance: refused', refusal(), 'SQL136: auth.users is not as expected')
load(`update auth.users set instance_id = default where id = ${kid}; create or replace function revoke_guardian_link(p_link_id uuid) returns void language sql as 'select null::void'`)
check('another version of a function: refused', refusal().startsWith('SQL136: a function is not the one'), true)
load(functionOf(LINKS, 'revoke_guardian_link'))
load(main); load(main)
const after = load(`\\x\n${read('sql/136-guardian-link-end-postcheck.sql')}`)
console.log(after)
check('the postcheck: two definers, signed-in accounts only', /definers\|2/.test(after) && /signed_in_can_call\|t/.test(after) && /visitor_can_call\|f/.test(after), true)

// A request that was not accepted.
check('asked and cancelled: an adult athlete stays public', `${(await ask(STRANGER, ADULT)).length} ${await end(STRANGER, ADULT)}${await statusOf(STRANGER, ADULT)} ${await profile(ADULT)}`, '36 revoked true false')
check('cancelled twice: the same', `${await end(STRANGER, ADULT)}${await statusOf(STRANGER, ADULT)} ${await profile(ADULT)}`, 'revoked true false')
await ask(STRANGER, ADULT); await answer(STRANGER, ADULT, 'declined')
check('a request the athlete declined stays declined, and the profile stays', `${await end(STRANGER, ADULT)}${await statusOf(STRANGER, ADULT)} ${await profile(ADULT)}`, 'declined true false')
await link(MUM, CHILD)
check('a child with an accepted guardian opens the profile', `${await setPublic(CHILD)}${await profile(CHILD)}`, 'true true')
await ask(STRANGER, CHILD); await end(STRANGER, CHILD)
check("somebody else's cancelled request changes nothing for them", await profile(CHILD), 'true true')
await ask(STRANGER, CHILD); await answer(STRANGER, CHILD, 'declined'); await end(STRANGER, CHILD)
check('nor a declined one', await profile(CHILD), 'true true')

// Asking again while linked.
const first = await q(`select consent_at from guardian_links where guardian_id = '${MUM}' and athlete_id = '${CHILD}'`)
check('asking again while linked is refused', await ask(MUM, CHILD), 'GUARDIAN_ALREADY_LINKED')
check('and the link, its consent and the profile stay', `${await statusOf(MUM, CHILD)} ${await q(`select consent_at = '${first}' from guardian_links where guardian_id = '${MUM}' and athlete_id = '${CHILD}'`)} ${await profile(CHILD)}`, 'accepted t true true')
check('twenty at once: the same', `${(await Promise.all(Array.from({ length: 20 }, () => ask(MUM, CHILD)))).every(text => text === 'GUARDIAN_ALREADY_LINKED')} ${await statusOf(MUM, CHILD)}`, 'true accepted')

// Taking an accepted consent back still closes the profile.
await link(DAD, CHILD)
check('one of two guardians ends theirs: still public', `${await end(MUM, CHILD)}${await profile(CHILD)}`, 'true true')
check('the last one ends theirs: closed at once, no consent', `${await end(DAD, CHILD)}${await profile(CHILD)}`, 'false false')
check('the child cannot open it alone', await setPublic(CHILD), 'PUBLIC_REQUIRES_GUARDIAN_LINK')
check('ended twice: the same', `${await end(DAD, CHILD)}${await profile(CHILD)}`, 'false false')
check('asked and accepted again: linked as before', `${(await ask(DAD, CHILD)).length} ${await answer(DAD, CHILD)}${await setPublic(CHILD)}${await profile(CHILD)}`, '36 true true')
await link(MUM, ADULT)
check('an adult athlete whose accepted guardian leaves: as before, closed', `${await end(MUM, ADULT)}${await profile(ADULT)}`, 'false false')
check('and can open it again alone', `${await setPublic(ADULT)}${await profile(ADULT)}`, 'true false')

// Who may.
await ask(STRANGER, CHILD)
check("nobody ends somebody else's link", await end(DAD, CHILD, STRANGER), 'GUARDIAN_LINK_NOT_FOUND')
check('the athlete does not end it here either', await end(DAD, CHILD, CHILD), 'GUARDIAN_LINK_NOT_FOUND')
check('a visitor calls neither', `${(await q(`select revoke_guardian_link('${id(99)}')`, null, 'anon')).includes('permission denied')} ${(await q(`select request_guardian_link('a', true)`, null, 'anon')).includes('permission denied')}`, 'true true')
check('the refusals of a request are as before', [await q(`select request_guardian_link('${mail(CHILD)}', false)`, MUM), await ask(NOROLE, CHILD), await ask(MUM, MUM), await ask(MUM, CHILD, 'nobody@example.com'), await ask(MUM, NOPROFILE)].join(' '), 'CONSENT_REQUIRED GUARDIAN_ROLE_REQUIRED CANNOT_LINK_SELF ATHLETE_NOT_FOUND ATHLETE_PROFILE_REQUIRED')
check('an email in capitals with spaces finds the same athlete', `${(await ask(MUM, CHILD, `  ${mail(CHILD).toUpperCase()} `)).length} ${await statusOf(MUM, CHILD)}`, '36 pending')
check('the athlete is told of a request', await q(`select count(1) > 0 from notifications where user_id = '${CHILD}' and source_key like 'guardian_link_request:%'`), 't')

// The same moment.
const pairs = Array.from({ length: 40 }, (_, n) => id(1000 + n))
const both = `'${pairs.join("','")}'`
load(`insert into auth.users (id, email) select who, who || '@example.com' from unnest(array[${both}]::uuid[]) who; insert into profiles (id, role) select unnest(array[${both}]::uuid[]), 'user';
insert into athlete_profiles (user_id, birth_date) select unnest(array[${both}]::uuid[]), current_date - interval '13 years';
insert into guardian_links (guardian_id, athlete_id, status, consent_at) select g, who, 'accepted', now() from unnest(array[${both}]::uuid[]) who, unnest(array['${MUM}', '${DAD}']::uuid[]) g;
update athlete_profiles set is_public = true, guardian_consent_at = now() where user_id in (${both});`)
const slowEnd = async (who, child) => q(`begin; select revoke_guardian_link('${await linkOf(who, child)}'); select pg_sleep(0.05); commit;`, who)
const ends = await Promise.all(pairs.flatMap(child => [slowEnd(MUM, child), slowEnd(DAD, child)]))
check('two guardians end theirs at once, 40 children: nobody is refused', String(ends.filter(text => text.length).length), '0')
check('and every profile is closed, with no consent', await q(`select count(1) filter (where is_public) || ' ' || count(guardian_consent_at) from athlete_profiles where user_id in (${both})`), '0 0')
load(`update guardian_links set status = 'accepted', revoked_at = null where athlete_id in (${both}) and guardian_id = '${MUM}'; update athlete_profiles set guardian_consent_at = now() where user_id in (${both});`)
const slowOpen = child => q(`begin; update athlete_profiles set is_public = true where user_id = '${child}'; select pg_sleep(0.05); commit;`, child)
const opens = await Promise.all(pairs.flatMap(child => [slowOpen(child), slowEnd(MUM, child)]))
check('the child opens the profile as the last guardian leaves: none ends up public', await q(`select count(1) from athlete_profiles where user_id in (${both}) and is_public`), '0')
check('and nobody meets a deadlock', String(opens.filter(text => text.includes('deadlock')).length), '0')
load(`update guardian_links set status = 'pending', revoked_at = null where athlete_id in (${both}) and guardian_id = '${DAD}';`)
await Promise.all(pairs.flatMap(child => [answer(DAD, child), slowEnd(DAD, child)]))
check('accepted and cancelled at once: no consent is left behind', await q(`select count(1) from athlete_profiles a where user_id in (${both}) and guardian_consent_at is not null and not exists (select 1 from guardian_links g where g.athlete_id = a.user_id and g.status = 'accepted')`), '0')

// 200,000 accounts.
load(`insert into auth.users (id, email) select gen_random_uuid(), 'big' || n || '@example.com' from generate_series(1, 200000) n; analyze;`)
const plan = await q(`explain select u.id from auth.users u where u.instance_id = '00000000-0000-0000-0000-000000000000' and lower(u.email::text) = lower(trim(' BIG777@example.com ')) limit 1`)
check('the athlete is found through the index', plan.includes('users_instance_id_email_idx'), true)
const took = Number((await q(`explain (analyze, format json) select request_guardian_link('${mail(CHILD)}', true)`, STRANGER)).match(/"Execution Time": ([\d.]+)/)[1])
console.log(`a request among 200,000 accounts: ${took.toFixed(1)} ms`)
check('a request takes under 50 ms', took < 50, true)

const down = read('sql/136-guardian-link-end-down.sql')
load(down); load(down)
check('after the rollback both functions are those of SQL21', await q(`select string_agg(md5(prosrc), ' ' order by proname) from pg_proc where proname in ('request_guardian_link', 'revoke_guardian_link')`), 'bf71d3b3d11a73f858aab7bdacf795f6 89eeaada2108f8a448fbfb7f2b2319f9')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
