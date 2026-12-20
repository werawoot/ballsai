import type { MyTraining } from './data'

// Null means missing telemetry, even if another programme recorded some time that day.
export function timedDay(training: MyTraining, date: string) {
  if (!training.available) return null
  let total = 0
  for (const [id, days] of Object.entries(training.checkins)) {
    if (!days.includes(date)) continue
    const seconds = training.seconds?.[id]?.[date]
    if (seconds == null) return null
    total += seconds
  }
  return total
}

export function lastSeven(training: MyTraining, today: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(today) - (6 - i) * 86400000)
    return { weekday: date.getUTCDay(), seconds: timedDay(training, date.toISOString().slice(0, 10)) }
  })
}

export function historyWeek(checkins: import('./progress').HistoryCheckin[], today: string) {
  const training: MyTraining = { available: true, enrollments: [], checkins: {} }
  const seconds: NonNullable<MyTraining['seconds']> = {}
  const start = new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10)
  for (const row of checkins) {
    if (row.session_date < start || row.session_date > today) continue
    const id = row.enrollment_id
    const dates = training.checkins[id] ??= []
    dates.push(row.session_date)
    if (row.seconds_trained != null) (seconds[id] ??= {})[row.session_date] = row.seconds_trained
  }
  return lastSeven({ ...training, seconds }, today)
}
