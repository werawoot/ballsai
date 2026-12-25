import type { Program } from './content'
import type { TrainingTodayView } from './today'
import { endedProgrammes, type EndedProgramme } from './programme-end'
import { nextSession, todayMissionList, weeklyGoal, type NextSession } from '@/lib/athlete-home'

// /today, the training app's first screen (owner, 4 and 24 Dec 2026): what to train now and how the
// week stands. Counted from the athlete's own check-ins (SQL63: one per programme per day) against
// the programmes they chose. Free of React and the database (tests/today-page.test.ts).

/** Which line goes beside the week's ring; `left` is what is still to do. A rest day never says
 * "start", even in a week with nothing done yet. */
export function weekLine(week: { done: number; planned: number }, rest = false) {
  const left = week.planned - week.done
  return { key: left <= 0 ? 'ringFull' as const : week.done === 0 && !rest ? 'ringStart' as const : 'ringLeft' as const, left }
}

export type TodayState = 'unavailable' | 'noProgramme' | 'rest' | 'train' | 'allDone' | 'ended'
export type TodaySession = { programId: string; enrollmentId: string; program: Program; done: boolean }
/** This week in sessions; minutes credit the timer's seconds, or the planned length without them. */
export type TodayWeek = { done: number; planned: number; minutes: number }
export type TodaySummary = {
  state: TodayState
  sessions: TodaySession[]
  week: TodayWeek | null
  next: NextSession | null
  /** On a day with nothing planned: a programme with a session missed earlier this week, which today can still make up. */
  makeUp: TodaySession | null
  /** Programmes whose sessions are over: alone they are the day's news, beside a running one a line below it. */
  ended: EndedProgramme[]
}

const EMPTY = { sessions: [], week: null, next: null, makeUp: null, ended: [] }

export function todaySummary(view: TrainingTodayView | null): TodaySummary {
  if (!view) return { state: 'unavailable', ...EMPTY }
  if (view.programs.length === 0) return { state: 'noProgramme', ...EMPTY }
  const sessions = todayMissionList(view).map((item, index) => ({ programId: item.programId, enrollmentId: view.today[index].enrollment.id, program: item.program, done: item.done }))
  // A session done on an unplanned day is still today's training, not a rest day.
  const trained = view.programs.some(item => item.progress.doneToday)
  const ended = endedProgrammes(view)
  // Nothing is left to train: that is an ending, not one more rest day.
  const state: TodayState = ended.length === view.programs.length ? 'ended' : sessions.length === 0 ? (trained ? 'allDone' : 'rest') : sessions.every(item => item.done) ? 'allDone' : 'train'
  const goals = view.programs.map(item => weeklyGoal(item.progress, item.program.minutes))
  const sum = (key: 'planned' | 'done' | 'minutes') => goals.reduce((total, goal) => total + (goal?.[key] ?? 0), 0)
  const missed = view.programs.find(({ progress }) => {
    const before = progress.thisWeek.slice(0, progress.thisWeek.findIndex(day => day.isToday))
    return before.filter(day => day.planned).length > progress.thisWeek.filter(day => day.done).length
  })
  return {
    state, sessions, ended,
    week: sum('planned') === 0 ? null : { done: sum('done'), planned: sum('planned'), minutes: Math.round(sum('minutes')) },
    next: nextSession(view),
    makeUp: state === 'rest' && missed ? { programId: missed.program.id, enrollmentId: missed.enrollment.id, program: missed.program, done: false } : null,
  }
}
