import type { Program } from './content'
import type { TrainingTodayView } from './today'
import { nextSession, todayMissionList, weeklyGoal, type NextSession } from '@/lib/athlete-home'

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

export type TodayState = 'unavailable' | 'noProgramme' | 'rest' | 'train' | 'allDone'
export type TodaySession = { programId: string; program: Program; minutes: number; drills: number; week: number; weeks: number; done: boolean }
/** A day of this week, counted per programme: a day is done only when every planned session is. */
export type TodayDay = { date: string; weekday: number; isToday: boolean; planned: number; done: number }
/** This week in sessions and in planned minutes (each check-in credits its programme's length). */
export type TodayWeek = { done: number; planned: number; minutes: number; plannedMinutes: number; percent: number }
export type TodaySummary = {
  state: TodayState
  sessions: TodaySession[]
  done: number
  planned: number
  /** Planned minutes of today's sessions not yet checked in. */
  minutesLeft: number
  streak: number
  week: TodayWeek | null
  days: TodayDay[]
  next: NextSession | null
}

const EMPTY = { sessions: [], done: 0, planned: 0, minutesLeft: 0, week: null, days: [], next: null }

export function todaySummary(view: TrainingTodayView | null, streak: number): TodaySummary {
  if (!view) return { state: 'unavailable', streak, ...EMPTY }
  if (view.programs.length === 0) return { state: 'noProgramme', streak, ...EMPTY }
  const sessions = todayMissionList(view).map(item => {
    const progress = view.today.find(entry => entry.program.id === item.programId)!.progress
    return { programId: item.programId, program: item.program, minutes: item.minutes, drills: item.program.drills.length, week: progress.week, weeks: item.program.weeks, done: item.done }
  })
  const state: TodayState = sessions.length === 0 ? 'rest' : sessions.every(item => item.done) ? 'allDone' : 'train'
  const days = view.week.map((day, index) => ({
    date: day.date, weekday: day.weekday, isToday: day.isToday,
    planned: view.programs.filter(item => item.progress.thisWeek[index]?.planned).length,
    done: view.programs.filter(item => item.progress.thisWeek[index]?.done).length,
  }))
  const goals = view.programs.map(item => ({ goal: weeklyGoal(item.progress, item.program.minutes), minutes: item.program.minutes }))
  const planned = goals.reduce((sum, item) => sum + (item.goal?.planned ?? 0), 0)
  const plannedMinutes = goals.reduce((sum, item) => sum + (item.goal?.planned ?? 0) * item.minutes, 0)
  const minutes = goals.reduce((sum, item) => sum + (item.goal?.minutes ?? 0), 0)
  const week = planned === 0 ? null : {
    done: goals.reduce((sum, item) => sum + (item.goal?.done ?? 0), 0), planned, minutes: Math.round(minutes), plannedMinutes,
    percent: plannedMinutes === 0 ? 0 : Math.min(100, Math.round((minutes / plannedMinutes) * 100)),
  }
  return {
    state, sessions, streak, week, days,
    done: view.doneToday,
    planned: view.plannedToday,
    minutesLeft: sessions.filter(item => !item.done).reduce((sum, item) => sum + item.minutes, 0),
    next: nextSession(view),
  }
}
