import { getProgram } from './content'
import type { Enrollment } from './data'
import type { HistoryCheckin } from './progress'
import { sessionDates } from './schedule'

const day = 86400000
export function calendar(today: string, enrollments: Enrollment[], checkins: HistoryCheckin[]) {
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
