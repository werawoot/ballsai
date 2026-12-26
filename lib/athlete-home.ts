import { thaiDate } from './athlete-private'
import { getProgram, type Program } from './training/content'
import type { Enrollment, MyTraining } from './training/data'
import { sessionDates, trainingProgress, type Progress } from './training/schedule'
import type { TrainingTodayView } from './training/today'
import { COACH_SKILL_KEYS, type CoachSkillKey } from './coach-skills'

// The athlete's home (/profile) in the DOENSAI dashboard design (owner, 2 Nov 2026). Free of React
// and of the database, so every rule can be tested directly. Each number shown has a source:
// training counts come from the athlete's own check-ins (self-reported, SQL63) and earn no XP;
// the rating change comes from verified match results; skills only from a coach's assessment
// the athlete accepted (SQL69). Where the source is missing, nothing is shown.

export type WeeklyGoal = { done: number; planned: number; percent: number; minutes: number }

/**
 * Sessions done this week against sessions planned this week. A session made up on another day
 * of the same week counts (the rule of lib/training/schedule.ts); extra days never go past the plan.
 * Use the timer where recorded, otherwise the programme estimate.
 */
export function weeklyGoal(progress: Progress, minutesPerSession = 0): WeeklyGoal | null {
  const planned = progress.thisWeek.filter(day => day.planned).length
  if (planned === 0) return null
  const done = Math.min(planned, progress.thisWeek.filter(day => day.done).length)
  const seconds = progress.thisWeek.filter(day => day.done).slice(0, done)
    .reduce((sum, day) => sum + (progress.seconds?.[day.date] ?? minutesPerSession * 60), 0)
  return { done, planned, percent: Math.round((done / planned) * 100), minutes: seconds / 60 }
}

/** The Power Rating change of the last verified match; a void sets it back to 0 (sql/65). */
export function lastMatchChange(rating: { matches_played: number | null; last_rating_change: number | null } | null): number | null {
  if (!rating || !rating.matches_played || !rating.last_rating_change) return null
  return rating.last_rating_change
}

export const RADAR_MIN_SKILLS = 3
export type SkillRow = Partial<Record<CoachSkillKey, number | null>> & { source_level: string; created_at: string }
export type VerifiedSkills = { date: string; source: 'coach_verified' | 'performance_verified'; skills: [CoachSkillKey, number][] }

/** The latest assessment by a coach (or from performance), never the athlete's own. */
export function verifiedSkills(row: SkillRow | null): VerifiedSkills | null {
  if (!row || (row.source_level !== 'coach_verified' && row.source_level !== 'performance_verified')) return null
  const skills = COACH_SKILL_KEYS.flatMap(key => {
    const value = row[key]
    return typeof value === 'number' && Number.isFinite(value) ? [[key, value] as [CoachSkillKey, number]] : []
  })
  if (skills.length < RADAR_MIN_SKILLS) return null
  return { date: row.created_at, source: row.source_level, skills }
}

/** Points of a radar shape around (0, 0): the first axis straight up, clockwise, 99 on the rim. */
export function radarPoints(values: number[], radius: number): { x: number; y: number }[] {
  return values.map((value, index) => {
    const angle = (index / values.length) * Math.PI * 2 - Math.PI / 2
    const length = (Math.max(0, Math.min(99, value)) / 99) * radius
    const round = (n: number) => Math.round(n * 1000) / 1000 + 0
    return { x: round(Math.cos(angle) * length), y: round(Math.sin(angle) * length) }
  })
}

/** Monday 00:00 in Thailand (UTC+7, no daylight saving) of the week holding `today`, as UTC. */
export function bangkokWeekStart(today: string): string {
  const date = new Date(`${today}T00:00:00Z`)
  const weekday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - weekday)
  return new Date(date.getTime() - 7 * 3600_000).toISOString()
}

/** XP earned this week. The rows are athlete_xp_events, written only by verified match results. */
export function weekXp(rows: { xp_amount: number | null }[] | null | undefined): number {
  return (rows ?? []).reduce((sum, row) => sum + (typeof row.xp_amount === 'number' ? row.xp_amount : 0), 0)
}

export type WeekTotals = { done: number; planned: number; percent: number; minutes: number }

/**
 * The week of every active programme, counted as /training "my schedule" counts it (review,
 * 3 Nov 2026): sessions done against planned per programme, added up; minutes are each
 * programme's planned minutes per session done. All of it is the athlete's own check-ins (SQL63).
 */
export function weekTotals(view: TrainingTodayView): WeekTotals | null {
  const goals = view.programs.map(item => ({ program: item.program, goal: weeklyGoal(item.progress, item.program.minutes) }))
  const planned = goals.reduce((sum, item) => sum + (item.goal?.planned ?? 0), 0)
  if (planned === 0) return null
  const done = goals.reduce((sum, item) => sum + (item.goal?.done ?? 0), 0)
  const minutes = goals.reduce((sum, item) => sum + (item.goal?.minutes ?? 0), 0)
  return { done, planned, percent: Math.round((done / planned) * 100), minutes: Math.round(minutes) }
}

// --- The home of the third reference (owner, 3 Nov 2026) ----------------------------------
//
// "แต้มขยัน" (effort points, owner's choice "เอาแต้มขยัน"): 50 for each programme session the
// athlete checks in. They are worked out from training_checkins, which the database already
// holds to one per programme per day, at most 3 active programmes, back-dated 6 days at most
// (SQL63), so a repeated tap cannot add any. They are kept apart from XP: they never change
// the level, the card or a rank, and the page says they are self-reported.

export const EFFORT_PER_SESSION = 50

export type MissionItem = { programId: string; program: Program; minutes: number; done: boolean; points: number }

/** Today's missions: each programme planned today, in the order /training lists them. */
export function todayMissionList(view: TrainingTodayView): MissionItem[] {
  return view.today.map(item => ({ programId: item.program.id, program: item.program, minutes: item.program.minutes, done: item.done, points: EFFORT_PER_SESSION }))
}

export type EffortSummary = { todayEarned: number; todayPossible: number; week: number }

export function effortSummary(view: TrainingTodayView): EffortSummary {
  const week = view.programs.reduce((sum, item) => sum + (weeklyGoal(item.progress)?.done ?? 0), 0)
  return {
    todayEarned: view.doneToday * EFFORT_PER_SESSION,
    todayPossible: view.plannedToday * EFFORT_PER_SESSION,
    week: week * EFFORT_PER_SESSION,
  }
}

/** Minutes of every session done on the active programmes, at each programme's planned length. */
export function totalMinutes(view: TrainingTodayView): number {
  return Math.round(view.programs.reduce((sum, { progress, program }) => {
    const timed = Object.values(progress.seconds ?? {})
    return sum + (progress.done - timed.length) * program.minutes * 60 + timed.reduce((a, b) => a + b, 0)
  }, 0) / 60)
}

export type NextSession = { date: string; programId: string; program: Program }

/** The next session after today: today's sessions are the missions already shown above it. */
export function nextSession(view: TrainingTodayView): NextSession | null {
  const today = view.week.find(day => day.isToday)?.date ?? ''
  const coming = view.programs
    .filter(item => item.progress.next !== null)
    .map(item => ({ item, date: sessionDates(item.enrollment.start_date, item.enrollment.weekdays, item.program.weeks).find(day => day > today) ?? null }))
    .filter((entry): entry is { item: typeof entry.item; date: string } => Boolean(entry.date))
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  return coming ? { date: coming.date, programId: coming.item.program.id, program: coming.item.program } : null
}

/**
 * Training days in a row: planned training days kept, counted back from today. A rest day is
 * skipped, never a break, so a child is not pushed to train every day; today does not break the
 * run before it is trained; and a week whose missed day was made up later that week counts whole,
 * the same rule as lib/training/schedule.ts. Self-reported, like every check-in.
 */
/**
 * Days in a row from the whole history (/progress, /progress/wrapped, the guardian's page): every
 * programme the athlete ever chose, a finished or stopped one too, so changing programme never costs
 * the days already trained.
 */
export function historyStreak(history: { available: boolean; enrollments: Enrollment[]; checkins: { enrollment_id: string; session_date: string }[] }, today: string): number {
  const checkins: Record<string, string[]> = {}
  for (const row of history.checkins) (checkins[row.enrollment_id] ??= []).push(row.session_date)
  return dayStreak({ available: history.available, enrollments: history.enrollments, checkins }, today)
}

/** The days a programme asked for. A stopped one asks for nothing from the day it was stopped, unless that day
 * was trained. Once every session is recorded, one done before its planned day stands in for that day, so a
 * completed programme leaves no missed day behind. */
function askedDays({ start_date: start, weekdays, status, updated_at: changed }: Enrollment, weeks: number, checkins: string[]): string[] {
  const dates = sessionDates(start, weekdays, weeks)
  if (status === 'stopped') {
    const stop = thaiDate(new Date(changed ?? start))
    return dates.filter(day => day < stop || checkins.includes(day))
  }
  const last = [...checkins].sort().at(-1) ?? ''
  const early = dates.filter(day => day > last)
  if (early.length === 0 || !last || trainingProgress({ start, weekdays, weeks, checkins, today: last }).done < dates.length) return dates
  const instead = [...new Set(checkins)].filter(day => !dates.includes(day)).sort().slice(-early.length)
  return [...dates.filter(day => day <= last), ...instead]
}

export function dayStreak(training: MyTraining, today: string): number {
  const planned = new Set<string>()
  const done = new Set<string>()
  let earliest = today
  for (const enrollment of training.enrollments) {
    const program = getProgram(enrollment.program_id)
    if (!program) continue
    const checkins = training.checkins[enrollment.id] ?? []
    for (const day of askedDays(enrollment, program.weeks, checkins)) planned.add(day)
    for (const day of checkins) done.add(day)
    if (enrollment.start_date < earliest) earliest = enrollment.start_date
  }
  const shift = (day: string, days: number) => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10) }
  const mondayOf = (day: string) => shift(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
  let streak = 0
  let weekEnd = today
  for (let weeks = 0; weeks < 60 && weekEnd >= earliest; weeks++) {
    const monday = mondayOf(weekEnd)
    const days: string[] = []
    for (let day = weekEnd; day >= monday; day = shift(day, -1)) days.push(day)
    // Today counts only once trained; until then it neither adds nor breaks.
    const plannedDays = days.filter(day => planned.has(day) && !(day === today && !done.has(day)))
    const doneDays = days.filter(day => done.has(day)).length
    if (doneDays >= plannedDays.length) {
      streak += plannedDays.length
      weekEnd = shift(monday, -1)
      continue
    }
    // Not kept: count back day by day until the first missed planned day.
    for (const day of days) {
      if (!planned.has(day)) continue
      if (done.has(day)) streak++
      else if (day !== today) return streak
    }
    return streak
  }
  return streak
}

export const HOME_TOURNAMENT_LIMIT = 3
type OpenRow = { id: string; status: string | null; start_date: string; end_date?: string | null }

/** Open for registration and not over yet, soonest first. */
export function openTournamentsAhead<Row extends OpenRow>(rows: Row[], today: string): Row[] {
  return rows
    .filter(row => row.status === 'open' && (row.end_date ?? row.start_date) >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .slice(0, HOME_TOURNAMENT_LIMIT)
}
