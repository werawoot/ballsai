// Sandbox only for SQL135, never Staging or Production. It makes an empty local database d135 (dropping an older one), loads
// 132-sandbox-base.sql and the repository's own guards, applies 135 twice, tries who can read a rank row, and rolls it back.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/135-sandbox-test.mjs
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(name, root), 'utf8')
const load = (sql, db = 'd135') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = warning;\n${sql}` }).toString().trim()
// One session: `user` is who is signed in, `role` is what the API connects as.
const q = (sql, user, role) => new Promise(done => execFile('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', 'd135', '-c',
  `${user ? `set request.jwt.claim.sub = '${user}'; ` : ''}${role ? `set role ${role}; ` : ''}${sql}`],
(error, out, err) => done(error ? err.split('\n')[0].split('ERROR:').pop().trim() : out.trim())))
const functionOf = (file, name) => { const sql = read(file), at = sql.indexOf(`create or replace function public.${name}(`); if (at < 0) throw new Error(name); return sql.slice(at, sql.indexOf('$$;', at) + 3) }
let passed = 0, failed = 0
const check = (name, got, want) => {
  const ok = got === want
  if (ok) passed += 1; else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`)
}

load('drop database if exists d135', 'postgres'); load('create database d135', 'postgres')
load(read('sql/checks/132-sandbox-base.sql'))
load(`alter table athlete_profiles add column birth_date date, add column guardian_consent_at timestamptz, add primary key (user_id), alter column is_public set not null, alter column is_public set default false;
alter table player_ranks add column hidden_by_admin boolean not null default false, add constraint player_ranks_player_id_profiles_fkey foreign key (player_id) references profiles(id) on delete set null;
create index player_ranks_public_ranking_idx on player_ranks (sport, season, pts desc);
create table guardian_links (id uuid primary key default gen_random_uuid(), guardian_id uuid, athlete_id uuid, status text, consent_at timestamptz, revoked_at timestamptz, unique (guardian_id, athlete_id));
create table athlete_profile_holds (user_id uuid primary key, reason text, hidden_by uuid, hidden_at timestamptz default now());
${functionOf('sql/21-guardian-links-v1.sql', 'is_accepted_guardian_for')}
${functionOf('sql/21-guardian-links-v1.sql', 'revoke_guardian_link')}
${functionOf('sql/21-guardian-links-v1.sql', 'enforce_guardian_consent_for_public_profile')}
create trigger athlete_profiles_guardian_consent_guard before insert or update of is_public, birth_date on athlete_profiles for each row execute function enforce_guardian_consent_for_public_profile();
${functionOf('sql/121-player-ranks-old-public-policy-v1.sql', 'player_ranks_follow_hold')}
create trigger player_ranks_follow_hold before insert or update of player_id on player_ranks for each row execute function player_ranks_follow_hold();
alter table guardian_links enable row level security;
create policy guardian_links_participants_select on guardian_links for select to authenticated using (guardian_id = (select auth.uid()) or athlete_id = (select auth.uid()) or (select is_admin()));
alter table athlete_profiles enable row level security;
create policy athlete_profiles_public_owner_guardian_select on athlete_profiles for select to anon, authenticated using (is_public = true or user_id = (select auth.uid()) or (select is_admin()) or (select is_accepted_guardian_for(user_id)));
create policy athlete_profiles_owner_update on athlete_profiles for update to authenticated using (user_id = (select auth.uid()) or (select is_admin())) with check (user_id = (select auth.uid()) or (select is_admin()));
alter table player_ranks enable row level security;
create policy "Admin can manage ranks" on player_ranks for all to public using (exists (select 1 from profiles where profiles.id = (select auth.uid()) and profiles.role = 'admin'));
${read('sql/120-admin-user-control-v1.sql').match(/create policy "player_ranks_select_public"[\s\S]*?;/)[0]}
create view public_ranking_provinces with (security_invoker = true) as select distinct sport, season, province from player_ranks;
grant usage on schema auth, public to anon, authenticated;
grant select on player_ranks, public_ranking_provinces, athlete_profiles, profiles to anon, authenticated;
-- As on the real projects: Supabase grants a visitor every right on the table and RLS decides; SQL35 took the writes from signed-in accounts.
grant all on player_ranks to anon;
grant select on guardian_links to authenticated;
grant update on athlete_profiles to authenticated;`)

const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const [ADMIN, GUARD, PENDING, OTHER, OPEN, CHILD, CLOSED, NOPROFILE, NEW] = [1, 2, 3, 4, 11, 12, 13, 14, 15].map(id)
const rankOf = who => id(Number(who.slice(0, 8)) + 100)
const rank = (who, name = `name ${who.slice(6, 8)}`) => `insert into player_ranks (id, player_id, player_name, team, province, sport, season, pts) values ('${rankOf(who)}', '${who}', '${name}', 'T', 'P${who.slice(6, 8)}', 'football', '2027', 1000);`
load(`insert into auth.users (id) select unnest(array['${[ADMIN, GUARD, PENDING, OTHER, OPEN, CHILD, CLOSED, NOPROFILE, NEW].join("','")}']::uuid[]);
insert into profiles values ('${ADMIN}', 'admin'), ('${GUARD}', 'user'), ('${PENDING}', 'user'), ('${OTHER}', 'user'), ${[OPEN, CHILD, CLOSED, NOPROFILE, NEW].map(who => `('${who}', 'user')`).join(', ')};
insert into guardian_links (id, guardian_id, athlete_id, status, consent_at) values ('${id(51)}', '${GUARD}', '${CHILD}', 'accepted', now()), ('${id(52)}', '${PENDING}', '${CHILD}', 'pending', now()), ('${id(53)}', '${GUARD}', '${CLOSED}', 'accepted', now());
insert into athlete_profiles (user_id, display_name, birth_date, is_public) values ('${OPEN}', 'open', '1990-01-01', true), ('${CHILD}', 'child', current_date - interval '13 years', true), ('${CLOSED}', 'closed', current_date - interval '13 years', false), ('${NEW}', 'new', '1990-01-01', false);
-- Rows from before the rule, one of somebody whose profile is already closed, one with no profile and one with no account.
${[OPEN, CHILD, CLOSED, NOPROFILE].map(who => rank(who)).join('\n')}
insert into player_ranks (id, player_id, player_name, province, sport, season, pts) values ('${id(200)}', null, 'no account', 'PX', 'football', '2027', 900);`)

const names = (user, role = user ? 'authenticated' : 'anon') => q(`select coalesce(string_agg(player_name, ',' order by player_name), '-') from player_ranks`, user, role)
const sees = (who, user) => q(`select count(1) from player_ranks where id = '${rankOf(who)}'`, user, user ? 'authenticated' : 'anon')
check('before: the row does not follow the profile yet', await sees(CLOSED), '1')

const main = read('sql/135-ranking-follows-profile-v1.sql')
console.log(load(`\\x\n${read('sql/135-ranking-follows-profile-precheck.sql')}`))
load(main); load(main)
const after = load(`\\x\n${read('sql/135-ranking-follows-profile-postcheck.sql')}`)
console.log(after)
check('the postcheck finds nobody who can write the flag', /writable\|f/.test(after), true)
for (const [who, user] of [['a visitor', null], ['the athlete', CLOSED]]) {
  await q(`update player_ranks set profile_private = false, pts = 1`, user, user ? 'authenticated' : 'anon')
  await q(`delete from player_ranks`, user, user ? 'authenticated' : 'anon')
  check(`${who} writes no rank row`, await q(`select count(1) filter (where profile_private) || ' ' || count(1) filter (where pts = 1) || ' ' || count(1) from player_ranks`), '2 0 5')
}

// Who reads what, with the rows that were there before.
check('a visitor: the public one and the row with no account', await names(), 'name 11,name 12,no account')
check('a signed-in stranger: the same', await names(OTHER), 'name 11,name 12,no account')
check('the provinces of the filter follow', await q(`select string_agg(province, ',' order by province) from public_ranking_provinces`, null, 'anon'), 'P11,P12,PX')
check('the athlete still reads their own', await sees(CLOSED, CLOSED), '1')
check('their guardian too', await sees(CLOSED, GUARD), '1')
check('a guardian whose request is not accepted does not', await sees(CLOSED, PENDING), '0')
check('an admin reads every row', await q('select count(1) from player_ranks', ADMIN, 'authenticated'), '5')

// Closing and opening, by the athlete.
const setPublic = (who, on, user = who) => q(`update athlete_profiles set is_public = ${on} where user_id = '${who}'`, user, 'authenticated')
check('the athlete closes the profile: gone at once', `${await setPublic(OPEN, false)}${await sees(OPEN)}`, '0')
check('and opens it: back, with the same points', `${await setPublic(OPEN, true)}${await q(`select pts from player_ranks where id = '${rankOf(OPEN)}'`, null, 'anon')}`, '1000')
check('another change to the profile leaves the row as it is', `${await q(`update athlete_profiles set display_name = 'x' where user_id = '${OPEN}'`, OPEN, 'authenticated')}${await sees(OPEN)}`, '1')

// The guardian takes the consent back.
check('the guardian takes the consent back: the row is gone', `${await q(`select revoke_guardian_link('${id(51)}')`, GUARD, 'authenticated')}${await sees(CHILD)}`, '0')
check('that guardian no longer reads it either', await sees(CHILD, GUARD), '0')
check('the child reads their own', await sees(CHILD, CHILD), '1')
check('the child cannot open it again alone', await setPublic(CHILD, true), 'PUBLIC_REQUIRES_GUARDIAN_LINK')
check('and it stays hidden', await sees(CHILD), '0')

// An admin's hide, and its end.
await q(`insert into athlete_profile_holds (user_id, reason) values ('${OPEN}', 'test'); update athlete_profiles set is_public = false where user_id = '${OPEN}'; update player_ranks set hidden_by_admin = true where player_id = '${OPEN}'`)
await q(`delete from athlete_profile_holds where user_id = '${OPEN}'; update player_ranks set hidden_by_admin = false where player_id = '${OPEN}'`)
check('the hide ends while the profile is still closed: still hidden', await sees(OPEN), '0')
await setPublic(OPEN, true)
check('the athlete opens it: back', await sees(OPEN), '1')

// New rows, moved rows, and a deleted profile.
await q(rank(NEW))
check('a new row of somebody with a closed profile starts hidden', await sees(NEW), '0')
await q(`update player_ranks set player_id = null where id = '${rankOf(NEW)}'`)
check('a row taken off an account stays hidden: whoever it was about has gone', await sees(NEW), '0')
await q(`update player_ranks set player_id = '${NEW}' where id = '${rankOf(NEW)}'`)
check('and given back to it, hidden', await sees(NEW), '0')
await setPublic(NEW, true)
check('until the profile opens', await sees(NEW), '1')
await q(`delete from athlete_profiles where user_id = '${NEW}'`)
check('the profile is deleted: hidden', await sees(NEW), '0')
await q(`insert into athlete_profiles (user_id, display_name, birth_date, is_public) values ('${NEW}', 'new', '1990-01-01', true)`)
check('a new public profile of the same account: shown', await sees(NEW), '1')
// Somebody leaves: the in-app deletion (the row loses its name and account, then the profile goes), and an account removed by hand.
const leavers = [21, 22].map(id)
for (const who of leavers) await q(`insert into profiles values ('${who}', 'user'); insert into athlete_profiles (user_id, birth_date, is_public) values ('${who}', '1990-01-01', true); ${rank(who)}`)
check('two public athletes are shown', `${await sees(leavers[0])}${await sees(leavers[1])}`, '11')
await q(`update player_ranks set player_id = null, player_name = 'ATHLETE REMOVED' where player_id = '${leavers[0]}'; delete from athlete_profiles where user_id = '${leavers[0]}'`)
await q(`delete from profiles where id = '${leavers[1]}'; delete from athlete_profiles where user_id = '${leavers[1]}'`)
check('they leave, each in their own way: neither row is shown', `${await sees(leavers[0])}${await sees(leavers[1])}`, '00')
load(main)
check('and running the file again does not bring them back', `${await sees(leavers[0])}${await sees(leavers[1])}`, '00')
check('a row that never had an account is still shown', await q(`select count(1) from player_ranks where id = '${id(200)}'`, null, 'anon'), '1')
const clash = (await q(`insert into athlete_profiles (user_id, is_public, birth_date) values ('${NEW}', false, '1990-01-01') on conflict (user_id) do update set is_public = excluded.is_public`))
check('a save that inserts or updates is followed too', `${clash}${await sees(NEW)}`, '0')

check('nobody writes the column', (await q(`update player_ranks set profile_private = false`, CLOSED, 'authenticated')).includes('permission denied'), true)
for (const name of ['player_ranks_follow_profile', 'athlete_profiles_mark_ranks']) check(`nobody calls ${name}`, (await q(`select ${name}()`, OPEN, 'authenticated')).includes('permission denied'), true)

// The same moment: a rank row made while the profile closes, in both orders, 40 athletes each way.
const pairs = Array.from({ length: 40 }, (_, n) => id(1000 + n))
load(`insert into profiles select unnest(array['${pairs.join("','")}']::uuid[]), 'user';
insert into athlete_profiles (user_id, birth_date, is_public) select unnest(array['${pairs.join("','")}']::uuid[]), '1990-01-01', true;`)
await Promise.all(pairs.flatMap((who, n) => {
  const make = `begin; ${n % 2 ? '' : 'select pg_sleep(0.02);'} ${rank(who)} select pg_sleep(0.05); commit;`
  const close = `begin; ${n % 2 ? 'select pg_sleep(0.02);' : ''} update athlete_profiles set is_public = false where user_id = '${who}'; select pg_sleep(0.05); commit;`
  return [q(make), q(close)]
}))
check('a row made while the profile closes: 40 made', await q(`select count(1) from player_ranks where player_id = any (array['${pairs.join("','")}']::uuid[])`), '40')
check('and none of them is shown', await q(`select count(1) from player_ranks where player_id = any (array['${pairs.join("','")}']::uuid[])`, null, 'anon'), '0')
// An admin saves a rank row (the form always names player_id, sql/35) while the same athlete closes the profile.
await q(`update athlete_profiles set is_public = true where user_id = any (array['${pairs.join("','")}']::uuid[])`)
const answers = await Promise.all(pairs.flatMap(who => [
  q(`begin; select 1 from player_ranks where player_id = '${who}' for update; select pg_sleep(0.05); update player_ranks set player_id = '${who}', pts = 1100 where player_id = '${who}'; commit;`),
  q(`begin; update athlete_profiles set is_public = false where user_id = '${who}'; select pg_sleep(0.05); commit;`),
]))
check('an admin saves a row while its profile closes: nobody is refused', String(answers.filter(text => text.includes('deadlock')).length), '0')
check('and both are kept', await q(`select count(1) filter (where pts = 1100) || ' ' || count(1) filter (where profile_private) from player_ranks where player_id = any (array['${pairs.join("','")}']::uuid[])`), '40 40')
const flips = Array.from({ length: 20 }, (_, n) => setPublic(OPEN, n % 2 === 0))
await Promise.all(flips)
check('20 changes at once by the same person end in agreement', await q(`select (select is_public from athlete_profiles where user_id = '${OPEN}') = (select not profile_private from player_ranks where player_id = '${OPEN}')`), 't')

// 100,000 ranked athletes, half of them closed.
load(`create table big as select gen_random_uuid() as who, n from generate_series(1, 100000) n;
insert into profiles select who, 'user' from big;
insert into athlete_profiles (user_id, display_name, birth_date, is_public) select who, 'big', '1990-01-01', n % 2 = 0 from big;
insert into player_ranks (player_id, player_name, province, sport, season, pts) select who, 'big ' || n, 'P' || n % 77, 'football', '2028', 500 + n % 2000 from big; analyze;`)
const ms = async (sql, user, role) => Number((await q(`explain (analyze, format json) ${sql}`, user, role)).match(/"Execution Time": ([\d.]+)/)[1])
const first = `select * from player_ranks where sport = 'football' and season = '2028' order by pts desc, id limit 51`
const deep = `${first} offset 49900`
const ahead = `select count(1) from player_ranks where sport = 'football' and season = '2028' and pts > 600`
for (const [name, sql, limit] of [['the first page', first, 50], ['the deepest page', deep, 400], ['my place', ahead, 200]]) {
  for (const [who, user, role] of [['a visitor', null, 'anon'], ['a guardian', GUARD, 'authenticated']]) {
    const took = await ms(sql, user, role)
    console.log(`${name}, ${who}, 100,000 rows: ${took.toFixed(1)} ms`)
    check(`${name} for ${who} under ${limit} ms`, took < limit, true)
  }
}
check('half of them are shown', await q(`select count(1) from player_ranks where season = '2028'`, null, 'anon'), '50000')
const started = Date.now()
load(`update athlete_profiles set is_public = false where user_id in (select who from big where n % 2 = 0 limit 1000)`)
const took = Date.now() - started
console.log(`1,000 profiles closed among 100,000: ${took} ms`)
check('1,000 profiles close in under 2 seconds', took < 2000, true)
check('and every one of them left the table', await q(`select count(1) from player_ranks where season = '2028'`, null, 'anon'), '49000')

const down = read('sql/135-ranking-follows-profile-down.sql')
load(down); load(down)
check('after the rollback the column, the triggers and the functions are gone', await q(`select (select count(1) from pg_attribute where attrelid = 'player_ranks'::regclass and attname = 'profile_private' and not attisdropped) || ' ' || (select count(1) from pg_trigger where tgname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks')) || ' ' || (select count(1) from pg_proc where proname in ('player_ranks_follow_profile', 'athlete_profiles_mark_ranks'))`), '0 0 0')
check('and the rule of SQL120 is back', await sees(CLOSED), '1')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
