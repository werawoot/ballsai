import { getProgram } from './content'
import type { HistoryCheckin, HistoryEnrollment } from './progress'
import { sessionDates } from './schedule'

export function ageGroup(age: number | null) {
  if (age == null || age < 10) return 'under10'
  return age < 14 ? 'from10' : age < 18 ? 'from14' : 'adult'
}

// Scale work intervals only. Keep the original rests and never exceed the catalogue.
export function duration(seconds: number, age: string, level: number) {
  const factor = age === 'adult' ? 1 : age === 'from14' ? .95 : age === 'from10' ? .85 : .7
  return Math.max(1, Math.round(seconds * factor * ([.6, .8, 1][level] ?? .6)))
}

const day = 86400000
export function calendar(today: string, enrollments: HistoryEnrollment[], checkins: HistoryCheckin[]) {
  const planned = new Set<string>()
  for (const entry of enrollments) {
    const program = getProgram(entry.program_id)
    if (program && entry.status === 'active') {
      for (const date of sessionDates(entry.start_date, entry.weekdays, program.weeks)) planned.add(date)
    }
  }
  const done = new Set(checkins.filter(row => row.session_date <= today).map(row => row.session_date))
  const dates = [...planned].sort()
  const first = dates[0]
  const last = dates.at(-1)
  const now = Date.parse(today)
  const anchor = first && first <= today && last && last >= today ? Date.parse(first) : now - 29 * day
  const start = anchor + Math.floor((now - anchor) / (30 * day)) * 30 * day
  return Array.from({ length: 30 }, (_, index) => {
    const date = new Date(start + index * day).toISOString().slice(0,10)
    const state = done.has(date) ? 'done' : planned.has(date) ? (date < today ? 'missed' : 'planned')
      : first && last && date >= first && date <= last ? 'rest' : 'off'
    return { date, state } as const
  })
}
