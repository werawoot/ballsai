// Sandbox only for SQL142 and the SQL141 it replaces, never Staging or Production. It makes an empty local database d142 (dropping an older one), starts
// from the rules of each project, and plays each person's upload and read. It ends with the rollback.
//   PGHOST=/tmp PGPORT=5544 PGUSER=postgres node sql/checks/142-sandbox-test.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

if (!/^(\/|localhost$|127\.)/.test(process.env.PGHOST ?? '')) throw new Error('sandbox only: set PGHOST to this computer')
const root = new URL('../../', import.meta.url)
const read = name => readFileSync(new URL(`sql/142-slip-names-${name}.sql`, root), 'utf8')
const load = (sql, db = 'd142') => execFileSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: `set client_min_messages = error;\n${sql}`, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim()
const attempt = sql => { try { return load(sql) || 'done' } catch (error) { return /row-level security|permission denied/.test(String(error.stderr)) ? 'refused' : String(error.stderr).split('ERROR:')[1]?.split('\n')[0].trim() } }
const sql141 = readFileSync(new URL('sql/141-slip-storage-rules-v1.sql', root), 'utf8')
let passed = 0, failed = 0
const check = (name, got, want) => { const ok = got === want; if (ok) passed += 1; else failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> ${got}`}`) }
const id = n => `00000000-0000-0000-0000-00000000000${n}`
const [payer, organizer, stranger, admin, team, otherTeam, draft, cup, otherOrganizer] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id)
const as = (who, sql) => attempt(`begin; select set_config('app.uid', '${who ?? ''}', true) \\g /dev/null
set local role ${who ? 'authenticated' : 'anon'}; ${sql}; commit;`)
const at = 1798900000000
const up = (who, name) => as(who, `insert into storage.objects (bucket_id, name) values ('slips', '${name}')`)
const sees = who => as(who, `select count(*) from storage.objects where bucket_id = 'slips'`)

load('drop database if exists d142', 'postgres'); load('create database d142', 'postgres')
load(`do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create function public.is_admin() returns boolean language sql stable as $$ select auth.uid() = '${admin}' $$;
create table storage.buckets (id text primary key, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
create table public.tournaments (id uuid primary key, organizer_id uuid);
create table public.teams (id uuid primary key, created_by uuid, tournament_id uuid, status text);
create table public.payments (user_id uuid, tournament_id uuid, slip_url text);
create index on public.teams (created_by); create index payments_slip_url_idx on public.payments (slip_url);
alter table storage.objects enable row level security; alter table public.teams enable row level security; alter table public.payments enable row level security;
create policy own on public.teams for select to authenticated using (created_by = (select auth.uid()));
create policy parties on public.payments for select to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.tournaments t where t.id = tournament_id and t.organizer_id = (select auth.uid())));
grant usage on schema auth, storage, public to anon, authenticated; grant select, insert, update, delete on storage.objects, public.teams, public.payments, public.tournaments to anon, authenticated;
insert into storage.buckets values ('slips', false, null, null), ('athlete-avatars', false, 1, null);
insert into public.tournaments values ('${cup}', '${organizer}');
insert into public.teams values ('${team}', '${payer}', '${cup}', 'pending'), ('${draft}', '${payer}', '${cup}', 'draft'), ('${otherTeam}', '${stranger}', '${cup}', 'pending');
insert into storage.objects (bucket_id, name) values ('slips', '1_old.jpg'), ('athlete-avatars', 'x/a.jpg');
create policy other on storage.objects for select to anon using (bucket_id = 'athlete-avatars');
create policy retention_due_read on storage.objects for select to anon using (false);
create policy retention_due_delete on storage.objects for delete to anon using (false);
create policy "Anyone can view slips" on storage.objects for select using (bucket_id = 'slips');
create policy "Anyone can upload slips" on storage.objects for insert with check (bucket_id = 'slips');`)

check('precheck knows the rules', load(read('precheck')), 't|t|2|1')
load(`create policy odd on storage.objects for select using (bucket_id = 'slips')`)
check('an unknown rule stops it', attempt(read('v1')), 'SQL142 found a rule on the slips bucket it does not know')
load(`drop policy odd on storage.objects; create policy odd on storage.objects for select using (true)`)
check('a rule for every bucket stops it', attempt(read('v1')), 'SQL142 found a rule that reaches every bucket')
check('and nothing changed', load(read('precheck')), 't|t|3|1')
load('drop policy odd on storage.objects'); load(sql141); load(read('v1')); load(read('v1'))
const after = 'slips_insert_own_team INSERT, slips_read_owner_organizer_admin SELECT|t|t|2|t|5242880|3|1'
check('postcheck, after SQL141 and running it twice', load(read('postcheck')), after)
const slip = `${payer}_${team}_${at + 1}.jpg`
check('signed out: no reading', sees(null), '0')
check('signed out: no upload', up(null, `${payer}_${team}_${at + 9}.jpg`), 'refused')
check('the payer uploads for a team of theirs', up(payer, slip), 'done')
check('not for a team not yet submitted', up(payer, `${payer}_${draft}_${at + 1}.jpg`), 'refused')
check('not for somebody else\'s team', up(payer, `${payer}_${otherTeam}_${at + 1}.jpg`), 'refused')
check('not under somebody else\'s id', up(stranger, `${payer}_${otherTeam}_${at + 1}.jpg`), 'refused')
check('a PNG and a WEBP too', [up(payer, `${payer}_${team}_${at}.png`), up(payer, `${payer}_${team}_${at}.webp`)].join(), 'done,done')
for (const name of ['x.jpg', `${payer}_${team}_${at}_more.jpg`, `${payer}_${team}_${at}.jpg.html`, `${payer}_${team}_${at}.jpeg`, `a/${payer}_${team}_${at}.jpg`, `${payer}_${team}_${slip}`]) check(`not a name of another shape: ${name.replaceAll(payer, 'payer').replaceAll(team, 'team')}`, up(payer, name), 'refused')
load(`insert into public.payments values ('${payer}', '${cup}', '${slip}')`)
check('the payer sees their own', sees(payer), '3')
check('the organizer of that competition sees it', sees(organizer), '1')
check('another organizer does not', sees(otherOrganizer), '0')
check('a signed-in stranger does not', sees(stranger), '0')
load(`insert into public.payments values ('${payer}', '${cup}', 'https://x/${payer}_${team}_${at}.png')`)
check('only the whole name opens a slip for the organizer', sees(organizer), '1')
check('an admin sees all', sees(admin), '4')
check('nobody overwrites one', as(stranger, `with x as (update storage.objects set name = 'z' where bucket_id = 'slips' returning 1) select count(*) from x`), '0')
check('nobody deletes one', as(stranger, `with x as (delete from storage.objects where bucket_id = 'slips' returning 1) select count(*) from x`), '0')
check('other buckets keep their rules', as(null, 'select count(*) from storage.objects'), '1')
load(`insert into public.teams select gen_random_uuid(), gen_random_uuid(), '${cup}', 'pending' from generate_series(1, 100000); analyze public.teams`)
const timed = work => { const start = Date.now(); return [work(), Date.now() - start] }
const [sent, took] = timed(() => up(payer, `${payer}_${team}_${at + 2}.jpg`))
check(`an upload among 100,000 teams (${took} ms with starting psql)`, `${sent} ${took < 1000}`, 'done true')
load(`insert into storage.objects (bucket_id, name) select 'slips', 's_' || n from generate_series(1, 50000) n;
insert into public.payments select gen_random_uuid(), '${cup}', 's_' || n from generate_series(1, 50000) n; analyze storage.objects; analyze public.payments`)
const [opened, open] = timed(() => as(organizer, `select count(*) from storage.objects where bucket_id = 'slips' and name = 's_77'`))
check(`the organizer opens one slip among 50,000 (${open} ms with starting psql)`, `${opened} ${open < 1000}`, '1 true')
check('by the index, not by reading every payment', /payments_slip_url_idx/.test(as(organizer, `explain select 1 from public.payments p join public.tournaments tr on tr.id = p.tournament_id where p.slip_url = 's_77' and tr.organizer_id = '${organizer}'`)) ? 'yes' : 'no', 'yes')
load(read('down'))
check('after the rollback nobody uploads', up(payer, `${payer}_${team}_${at + 3}.jpg`), 'refused')
check('and a stranger still sees nothing', sees(stranger), '0')
load(read('v1')); check('it can be applied again', load(read('postcheck')).startsWith(after.slice(0, 80)) ? 'yes' : 'no', 'yes')
// Staging had no rule on the bucket at all, and a database built from the runbook has those of sql/supabase-rls.sql.
const settled = () => load(read('postcheck')).startsWith(after.slice(0, 80)) ? 'yes' : 'no'
load(`drop policy "slips_insert_own_team" on storage.objects; drop policy "slips_read_owner_organizer_admin" on storage.objects`); load(read('v1'))
check('from no rule at all', settled(), 'yes')
const base = readFileSync(new URL('sql/supabase-rls.sql', root), 'utf8')
load(base.slice(base.indexOf('create policy "slips_public_read"'), base.lastIndexOf('commit;'))); load(read('v1'))
check('from the rules of runbook step 3', settled(), 'yes')
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
