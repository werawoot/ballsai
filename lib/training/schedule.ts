import type { Band } from './content'

// The training timetable: which weekdays, which dates, and what counts as done.
// Rules from docs/training-flow-v1.md: at least 2 rest days a week for U10–U13 and 1 for
// U14–U17, and a streak is planned sessions kept, never consecutive days.
// Weekdays are 0 = Monday … 6 = Sunday. Dates are Thai calendar days, YYYY-MM-DD.

export const MIN_REST_DAYS: Record<Band, number> = { u10_u13: 2, u14_u17: 1 }

export type WeekdayCheck = { ok: true } | { ok: false; reason: 'count' | 'rest' | 'invalid' }

export function checkWeekdays(days: number[], { band, perWeek }: { band: Band; perWeek: number }): WeekdayCheck {
  const unique = [...new Set(days)]
  if (unique.length !== days.length || unique.some(day => !Number.isInteger(day) || day < 0 || day > 6)) return { ok: false, reason: 'invalid' }
  if (unique.length !== perWeek) return { ok: false, reason: 'count' }
  if (7 - unique.length < MIN_REST_DAYS[band]) return { ok: false, reason: 'rest' }
  return { ok: true }
}

const asDate = (day: string) => new Date(`${day}T00:00:00Z`)
const iso = (date: Date) => date.toISOString().slice(0, 10)
export const addDays = (day: string, n: number) => { const d = asDate(day); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
/** 0 = Monday … 6 = Sunday. */
export const weekdayOf = (day: string) => (asDate(day).getUTCDay() + 6) % 7

/** The first session on or after `from`. */
export function firstSessionOnOrAfter(from: string, weekdays: number[]) {
  for (let i = 0; i < 7; i++) { const day = addDays(from, i); if (weekdays.includes(weekdayOf(day))) return day }
  return from
}

/** Whether a session done today counts in the plan: only a week that still has a planned day from
 * today on has a place for it (trainingProgress caps each week by its planned days). */
export const countsThisWeek = (weekdays: number[], today: string) => weekdays.some(day => day >= weekdayOf(today))

/** Weekdays changed on the way (owner, 27 Dec 2026; sql/130): from this day on the new ones count, and what was planned
 * before it stays as it stood. */
export type DaysChange = { from: string; kept: string[] }
export type Plan = { start: string; weekdays: number[]; change?: DaysChange | null }

/** The columns of an enrolment row that make its timetable; the last two are there once sql/130 is applied. */
export type PlanRow = { start_date: string; weekdays: number[]; days_from?: string | null; kept_dates?: string[] | null }
/** Before sql/130 there is nowhere to keep the days already planned, so no change is offered. */
export const canChangeDays = (row: PlanRow) => 'days_from' in row

/** The timetable of an enrolment row. */
export const planOf = (row: PlanRow): Plan =>
  ({ start: row.start_date, weekdays: row.weekdays, change: row.days_from ? { from: row.days_from, kept: row.kept_dates ?? [] } : null })

/** Every planned session date of an enrolment. */
export const plannedDays = (row: PlanRow, weeks: number) => { const plan = planOf(row); return sessionDates(plan.start, plan.weekdays, weeks, plan.change) }

/** What to keep when the weekdays change today: every week before this one as it was planned, and of this week as many
 * days as were trained. They are the planned ones it stood in for where there are any, so a day another programme asked
 * for too stays made up. The rest of this week's missed days are not held against the new ones. */
export function changeDays({ start, weekdays, change, weeks, checkins, today }: Plan & { weeks: number; checkins: string[]; today: string }): DaysChange {
  const monday = addDays(today, -weekdayOf(today)), next = checkins.includes(today) ? addDays(today, 1) : today
  const from = next > start ? next : start
  const dates = sessionDates(start, weekdays, weeks, change).filter(day => day < from)
  const asked = dates.filter(day => day >= monday), trained = [...new Set(checkins)].filter(day => day >= monday && day >= start && day < from).sort()
  const thisWeek = [...asked.filter(day => trained.includes(day)), ...asked.filter(day => !trained.includes(day)), ...trained.filter(day => !asked.includes(day))]
  return { from, kept: [...dates.filter(day => day < monday), ...thisWeek.slice(0, Math.min(trained.length, weekdays.length)).sort()] }
}

/** The days after a change: the new weekdays, never more in the week of the change than the programme asks of a week. */
function changedDates(weekdays: number[], weeks: number, { from, kept }: DaysChange): string[] {
  const dates = [...kept].sort(), total = weeks * weekdays.length
  const inWeek = new Map<string, number>()
  const count = (day: string) => { const monday = addDays(day, -weekdayOf(day)), n = (inWeek.get(monday) ?? 0) + 1; if (n <= weekdays.length) inWeek.set(monday, n); return n }
  dates.forEach(count)
  if (weekdays.length > 0) for (let day = from; dates.length < total; day = addDays(day, 1)) if (weekdays.includes(weekdayOf(day)) && count(day) <= weekdays.length) dates.push(day)
  return dates
}

/** Every planned session date: `weeks` weeks from the start date's week. */
export function sessionDates(start: string, weekdays: number[], weeks: number, change?: DaysChange | null): string[] {
  if (change) return changedDates(weekdays, weeks, change)
  const monday = addDays(start, -weekdayOf(start))
  const dates: string[] = []
  for (let w = 0; w < weeks; w++) for (const day of [...weekdays].sort((a, b) => a - b)) {
    const date = addDays(monday, w * 7 + day)
    if (date >= start) dates.push(date)
  }
  // Starting mid-week shortens week 1; the plan still has weeks × perWeek sessions.
  const total = weeks * weekdays.length
  let w = weeks
  while (dates.length < total) {
    for (const day of [...weekdays].sort((a, b) => a - b)) if (dates.length < total) dates.push(addDays(monday, w * 7 + day))
    w++
  }
  return dates
}

export type Progress = {
  seconds?: Record<string, number>
  done: number; total: number; week: number; weeks: number
  today: string | null; next: string | null; doneToday: boolean; streakWeeks: number
  thisWeek: { date: string; weekday: number; planned: boolean; done: boolean; isToday: boolean }[]
}

/**
 * Where an athlete stands on a programme. `checkins` are the session dates checked in. A
 * session counts if it was checked in on its planned day or any day of the same week (a
 * missed Tuesday done on Wednesday still counts); a week is "kept" when every planned session
 * of that week is done. The streak is the run of kept weeks ending with the last full week
 * (or this week, once it is kept).
 */
export function trainingProgress({ start, weekdays, change, weeks, checkins, today, seconds }: Plan & { seconds?: Record<string, number>; weeks: number; checkins: string[]; today: string }): Progress {
  const dates = sessionDates(start, weekdays, weeks, change)
  const startMonday = addDays(start, -weekdayOf(start))
  const weekIndex = (day: string) => Math.floor((asDate(day).getTime() - asDate(startMonday).getTime()) / (7 * 86400000))
  const doneByWeek = new Map<number, number>()
  for (const day of new Set(checkins)) doneByWeek.set(weekIndex(day), (doneByWeek.get(weekIndex(day)) ?? 0) + 1)
  const plannedByWeek = new Map<number, number>()
  for (const day of dates) plannedByWeek.set(weekIndex(day), (plannedByWeek.get(weekIndex(day)) ?? 0) + 1)
  let done = 0
  for (const [w, planned] of plannedByWeek) done += Math.min(planned, doneByWeek.get(w) ?? 0)
  // Use the same weekly cap for measured and untimed sessions, in chronological order.
  const credited: Record<string, number> = {}
  if (seconds) {
    const slots = new Map(plannedByWeek)
    for (const date of [...new Set(checkins)].sort()) {
      const w = weekIndex(date)
      const left = slots.get(w) ?? 0
      if (!left) continue
      slots.set(w, left - 1)
      if (seconds[date] != null) credited[date] = seconds[date]
    }
  }
  const currentWeek = weekIndex(today)
  const kept = (w: number) => (doneByWeek.get(w) ?? 0) >= (plannedByWeek.get(w) ?? Infinity)
  let streakWeeks = 0
  for (let w = kept(currentWeek) ? currentWeek : currentWeek - 1; w >= 0 && kept(w); w--) streakWeeks++
  const doneToday = checkins.includes(today)
  // Every session recorded, perhaps a day early: nothing more is planned.
  const complete = done >= dates.length
  const remaining = complete ? [] : dates.filter(day => day >= today && !(day === today && doneToday))
  const thisMonday = addDays(today, -weekdayOf(today))
  return {
    ...(seconds ? { seconds: credited } : {}),
    // Week 1 is the week of the first session. A mid-week start puts the last sessions in one more calendar
    // week; that is still the last week of the plan.
    done, total: dates.length, weeks, week: Math.min(Math.max(currentWeek - weekIndex(dates[0]) + 1, 1), weeks),
    today: dates.includes(today) && (doneToday || !complete) ? today : null,
    next: remaining.find(day => day > today || (day === today && !doneToday)) ?? null,
    doneToday, streakWeeks,
    thisWeek: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(thisMonday, i)
      return { date, weekday: i, planned: dates.includes(date), done: checkins.includes(date), isToday: date === today }
    }),
  }
}
