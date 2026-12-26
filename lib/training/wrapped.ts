import { getProgram } from './content'
import type { Enrollment } from './data'
import type { HistoryCheckin } from './progress'

// /progress/wrapped (owner, 4 Dec 2026): this week or this month in a few big numbers. Only the
// athlete's own records: check-ins (one per programme per day, sql/63), each credited at its
// programme's planned length, and the runs they logged (sql/108). A check-in whose programme left
// the catalogue is counted as a session but adds no minutes, rather than a guessed length. Free of
// React and the database (tests/wrapped.test.ts).

export const WRAPPED_PERIODS = ['week', 'month'] as const
export type WrappedPeriod = typeof WRAPPED_PERIODS[number]

export function parsePeriod(value: unknown): WrappedPeriod {
  return value === 'week' ? 'week' : 'month'
}

const shift = (day: string, by: number) => {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + by)
  return date.toISOString().slice(0, 10)
}

/** Monday (or the 1st) to today, both included, as Bangkok dates. */
export function periodRange(period: WrappedPeriod, today: string): { from: string; to: string; days: number } {
  const from = period === 'month' ? `${today.slice(0, 8)}01` : shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  return { from, to: today, days }
}

export type WrappedRun = { run_date: string; distance_m: number; duration_s: number }
export type WrappedSummary = {
  period: WrappedPeriod
  from: string
  to: string
  days: number
  sessions: number
  minutes: number
  /** Sessions whose programme is no longer known, so their minutes are not counted. */
  unknownLength: number
  trainedDays: string[]
  top: { programId: string; sessions: number } | null
  runs: { count: number; distanceM: number; durationS: number }
  empty: boolean
}

export function wrappedSummary({ period, today, enrollments, checkins, runs }: {
  period: WrappedPeriod; today: string; enrollments: Enrollment[]; checkins: HistoryCheckin[]; runs: WrappedRun[]
}): WrappedSummary {
  const { from, to, days } = periodRange(period, today)
  const inside = (day: string) => day >= from && day <= to
  const byId = new Map(enrollments.map(item => [item.id, item]))
  const unique = new Map<string, HistoryCheckin>()
  for (const row of checkins) if (inside(row.session_date)) unique.set(`${row.enrollment_id}|${row.session_date}`, row)

  let minutes = 0
  let unknownLength = 0
  const perProgram = new Map<string, number>()
  const trained = new Set<string>()
  for (const row of unique.values()) {
    trained.add(row.session_date)
    const programId = byId.get(row.enrollment_id)?.program_id
    const program = programId ? getProgram(programId) : null
    minutes += row.seconds_trained ?? (program?.minutes ?? 0) * 60
    if (!program) { if (row.seconds_trained == null) unknownLength += 1; continue }
    perProgram.set(program.id, (perProgram.get(program.id) ?? 0) + 1)
  }
  // On a tie, the programme trained first in the period (check-ins come oldest first).
  let top: WrappedSummary['top'] = null
  for (const [programId, count] of perProgram) if (!top || count > top.sessions) top = { programId, sessions: count }

  const periodRuns = runs.filter(run => inside(run.run_date))
  const sessions = unique.size
  return {
    period, from, to, days, sessions, minutes: Math.round(minutes / 60), unknownLength,
    trainedDays: [...trained].sort(),
    top,
    runs: {
      count: periodRuns.length,
      distanceM: periodRuns.reduce((sum, run) => sum + run.distance_m, 0),
      durationS: periodRuns.reduce((sum, run) => sum + run.duration_s, 0),
    },
    empty: sessions === 0 && periodRuns.length === 0,
  }
}
