import type { Program } from './content'
import type { TrainingTodayView, WeekDay } from './today'
import { nextSession, weekTotals, type NextSession, type WeekTotals } from '@/lib/athlete-home'

// /today, the training app's first screen (owner, 4 Dec 2026). Every number is the athlete's own
// check-ins (SQL63: one per programme per day) against the programmes they chose; minutes are each
// programme's planned length, never time measured. Free of React and the database, so it is tested
// directly (tests/today-page.test.ts).

export type DayPart = 'morning' | 'afternoon' | 'evening'

/** The hour in Thailand, whatever the server's clock zone. */
export function bangkokHour(now: Date): number {
  return (now.getUTCHours() + 7) % 24
}

export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  return 'evening'
}

export type TodayState = 'noProgramme' | 'rest' | 'train' | 'allDone'
export type TodaySession = { programId: string; program: Program; minutes: number; drills: number; done: boolean }
export type TodaySummary = {
  state: TodayState
  sessions: TodaySession[]
  done: number
  planned: number
  /** Planned minutes of today's sessions not yet checked in. */
  minutesLeft: number
  streak: number
  week: WeekTotals | null
  days: WeekDay[]
  next: NextSession | null
}

export function todaySummary(view: TrainingTodayView | null, streak: number): TodaySummary {
  if (!view || view.programs.length === 0) {
    return { state: 'noProgramme', sessions: [], done: 0, planned: 0, minutesLeft: 0, streak, week: null, days: view?.week ?? [], next: null }
  }
  const sessions = view.today.map(item => ({ programId: item.program.id, program: item.program, minutes: item.program.minutes, drills: item.program.drills.length, done: item.done }))
  const state: TodayState = sessions.length === 0 ? 'rest' : sessions.every(item => item.done) ? 'allDone' : 'train'
  return {
    state,
    sessions,
    done: view.doneToday,
    planned: view.plannedToday,
    minutesLeft: sessions.filter(item => !item.done).reduce((sum, item) => sum + item.minutes, 0),
    streak,
    week: weekTotals(view),
    days: view.week,
    next: nextSession(view),
  }
}
