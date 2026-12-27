// Sandbox only for SQL130, never Staging or Production: the plan the database works out for the reminder against the plan
// the app shows (lib/training/schedule.ts), over random athletes, most of whom changed their days one to four times.
// On the throwaway database of sql/checks/130-sandbox-test.sql, as a user who may reach it (Node 22.18 or later):
//   node sql/checks/130-plan-compare.mjs | psql -qAt -v ON_ERROR_STOP=1 -d d130
// It ends with "athletes 12000, changed ..., due ..., different 0". Rolls back.
import { addDays, changeDays, planOf, plannedDays, trainingProgress } from '../../lib/training/schedule.ts'

const N = 12000, today = '2027-03-10', cases = []
let seed = Number(process.argv[2] ?? 1)
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
const r = n => Math.floor(random() * n)
for (let i = 0; i < N; i++) {
  const size = 1 + r(5), pick = () => { const days = []; while (days.length < size) { const day = r(7); if (!days.includes(day)) days.push(day) } return days.sort() }
  let row = { start_date: addDays(today, -r(80)), weekdays: pick(), days_from: null, kept_dates: [] }, day = row.start_date
  const keen = [0, 0.3, 0.9, 1][r(4)], trained = []
  const live = end => { const asked = new Set(plannedDays(row, 8)); for (; day < end && day < today; day = addDays(day, 1)) if ((asked.has(day) && random() < keen) || random() < 0.05) trained.push(day) }
  for (let changes = r(5); changes > 0; changes--) {
    live(addDays(day, r(40)))
    if (day >= today) break
    const { from, kept } = changeDays({ ...planOf(row), weeks: 8, checkins: trained, today: day })
    row = { ...row, weekdays: pick(), days_from: from, kept_dates: kept }
  }
  live(today)
  const progress = trainingProgress({ ...planOf(row), weeks: 8, checkins: trained, today })
  cases.push({ id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`, row, trained, due: progress.today === today && !progress.doneToday, plan: plannedDays(row, 8).join() })
}
const list = (items, one) => items.map(one).join(',\n')
console.log(`do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
begin;
create or replace function public.training_today() returns date language sql stable as $$ select '${today}'::date $$;
alter table public.training_enrollments disable trigger user; alter table public.training_checkins disable trigger user;
create temp table app (id uuid, due boolean, plan text) on commit drop;
insert into app values ${list(cases, ({ id, due, plan }) => `('${id}',${due},'${plan}')`)};
insert into auth.users (id) select id from app;
insert into public.athlete_profiles (user_id, birth_date) select id, '2010-01-01' from app;
insert into public.training_enrollments (id, athlete_id, program_id, weekdays, start_date, days_from, kept_dates) values ${list(cases, ({ id, row }) => `('${id}','${id}','abc','{${row.weekdays}}','${row.start_date}',${row.days_from ? `'${row.days_from}'` : 'null'},'{${row.kept_dates}}')`)};
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) values ${list(cases.flatMap(({ id, trained }) => trained.map(date => [id, date])), ([id, date]) => `('${id}','${id}','${date}',1)`)};
select format('athletes %s, changed %s, due %s, different %s', count(*), count(*) filter (where e.days_from is not null), count(*) filter (where app.due),
  count(*) filter (where app.due <> public.training_due_today(e.athlete_id) or app.plan <> (select string_agg(d::text, ',' order by d) from public.training_planned_dates(e.start_date, e.weekdays, e.days_from, e.kept_dates) d)))
from public.training_enrollments e join app using (id);
rollback;`)
