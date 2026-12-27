import { thaiDate } from '../athlete-private'
import { getProgram } from './content'
import type { Enrollment } from './data'
import type { HistoryCheckin } from './progress'
import { plannedDays, planOf, trainingProgress } from './schedule'

// What the programmes an athlete chose asked of them, day by day. The calendar on /progress and the days in a
// row (lib/athlete-home.ts) read the same answer, so changing programme never looks different on two pages.
// Free of React and of the database.

const DAY = 86400000
const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10)

/** The days trained, by enrolment. */
export function daysTrained(checkins: HistoryCheckin[]): Record<string, string[]> {
  const days: Record<string, string[]> = {}
  for (const row of checkins) (days[row.enrollment_id] ??= []).push(row.session_date)
  return days
}

/** The days a programme asked for. One that no longer runs and was never trained asked for none: it was chosen
 * by mistake. A stopped one asks for nothing from the day it was stopped, unless that day was trained. Once
 * every session is recorded, one done before its planned day stands in for that day, so a completed programme
 * leaves no missed day behind. */
export function askedDays(enrollment: Enrollment, weeks: number, checkins: string[]): string[] {
  const { start_date: start, status, updated_at: changed } = enrollment
  if (status !== 'active' && checkins.length === 0) return []
  const dates = plannedDays(enrollment, weeks)
  if (status === 'stopped') {
    const stop = thaiDate(new Date(changed ?? start))
    return dates.filter(day => day < stop || checkins.includes(day))
  }
  const last = [...checkins].sort().at(-1) ?? ''
  const early = dates.filter(day => day > last)
  if (early.length === 0 || !last || trainingProgress({ ...planOf(enrollment), weeks, checkins, today: last }).done < dates.length) return dates
  const instead = [...new Set(checkins)].filter(day => !dates.includes(day)).sort().slice(-early.length)
  return [...dates.filter(day => day <= last), ...instead]
}

/** Thirty days for /progress: those of the programmes that run now, counted from their first day, with what is
 * still planned. The thirty days up to today when none runs, and for someone who has just changed programme:
 * what they trained in the one they left is from before the new one's first day, and stays on the page. */
export function calendar(today: string, enrollments: Enrollment[], checkins: HistoryCheckin[]) {
  const trained = daysTrained(checkins.filter(row => row.session_date <= today))
  const plans = enrollments.flatMap(entry => {
    const program = getProgram(entry.program_id)
    if (!program) return []
    const days = trained[entry.id] ?? []
    const asked = askedDays(entry, program.weeks, days)
    const all = [...asked, ...days].sort()
    return all.length ? [{ runs: entry.status === 'active', days, asked, first: entry.days_from ? [entry.start_date, all[0]].sort()[0] : all[0], last: all[all.length - 1] }] : []
  })
  const now = Date.parse(today)
  const monthAgo = isoDay(now - 29 * DAY)
  const running = plans.filter(plan => plan.runs)
  const first = running.map(plan => plan.first).sort()[0]
  const changed = plans.some(plan => !plan.runs && plan.days.some(day => day >= monthAgo && day < first))
  const anchor = !changed && first <= today && running.some(plan => plan.last >= today) ? Date.parse(first) : now - 29 * DAY
  const start = anchor + Math.floor((now - anchor) / (30 * DAY)) * 30 * DAY
  const asked = new Set(plans.flatMap(plan => plan.asked))
  const done = new Set(Object.values(trained).flat())
  return Array.from({ length: 30 }, (_, index) => {
    const date = isoDay(start + index * DAY)
    const state = done.has(date) ? 'done' : asked.has(date) ? (date < today ? 'missed' : 'planned')
      : plans.some(plan => date >= plan.first && date <= plan.last) ? 'rest' : 'off'
    return { date, state } as const
  })
}
