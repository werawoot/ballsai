import type { OpenStore } from './first-try'
import { guidedSummary, type GuidedRun, type sessionPlans, type Step } from './guided-run'
import { addDays } from './schedule'

// A guided session kept on this phone until it is saved (owner, 25 Dec 2026), so a reload, the back
// button, a phone that drops the tab or a field with no signal does not lose it. One per enrolment and
// day, so a second programme or a brother on the same phone does not replace it. Never sent anywhere by
// itself. The session page offers it again only to the same person, for the same enrolment, on the same
// day and against the same plan, paused where its timer stopped: the time away is not counted. One that
// was ended is also offered on /today, for as long as the database takes it.
export type SessionOf = { userId: string; enrollmentId: string; date: string }
/** `ended`: the person reached the end, or stopped there, with at least one whole drill: only the save is missing. */
export type SavedRun = { short: boolean; easier: boolean; ended: boolean; run: GuidedRun }
/** An ended session as the database will record it. */
export type Unsaved = SessionOf & { seconds: number; drills: number }
type Plans = Pick<ReturnType<typeof sessionPlans>, 'full' | 'easier' | 'short'>
type Row = SessionOf & SavedRun & { plan: string; drills: number }

/** A getter, because reading window.localStorage itself throws where storage is blocked. */
export const deviceStore: OpenStore = () => window.localStorage

const KEY = 'doensai.session'
const LATE_DAYS = 6 // sql/63 takes a check-in up to six days back
const MAX_SECONDS = 14400 // SQL123's limit
const MAX_DRILLS = 50 // SQL63's limit
const slot = (of: SessionOf) => `${of.enrollmentId} ${of.date}`
const planOf = (plans: Plans) => [plans.full, plans.easier, plans.short].map(steps => steps.map(step => `${step.drill}:${step.seconds}`).join()).join('|')
const within = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max

/** The steps a kept session was running. */
export const savedSteps = (plans: Plans, { short, easier }: Pick<SavedRun, 'short' | 'easier'>) => short ? plans.short : easier ? plans.easier : plans.full

/** Something to come back to: time on the timer or a set marked done and, once the session has ended, a
 * drill done in full, because a session without one cannot be saved. */
const worth = (run: GuidedRun, steps: readonly Step[]) => run.finished
  ? guidedSummary(run, steps, steps[steps.length - 1].drill + 1).drillsDone > 0
  : run.elapsed > 0 || run.done.length > 0

/** Whether a run read back is one this plan can hold (AGENTS.md rule 8: never claim more than was done). */
function fits(run: GuidedRun, steps: readonly Step[]) {
  return typeof run.finished === 'boolean' && within(run.step, 0, steps.length - 1) && within(run.elapsed, 0, MAX_SECONDS)
    && within(run.left, run.finished ? 0 : 1, steps[run.step].seconds)
    && Array.isArray(run.done) && new Set(run.done).size === run.done.length && run.done.every(step => within(step, 0, steps.length - 1))
}

/** What this phone still holds: today's sessions, and ended ones the database would still take. */
function held(open: OpenStore, today: string): Record<string, Row> {
  try {
    const kept = JSON.parse(open().getItem(KEY) ?? '{}') as Record<string, Row> | null
    return Object.fromEntries(Object.entries(kept ?? {}).filter(([, row]) => row?.date >= (row?.ended === true ? addDays(today, -LATE_DAYS) : today)))
  } catch { return {} }
}

/** Storage blocked: the session goes on, only a reload loses it. */
function hold(open: OpenStore, kept: Record<string, Row>) {
  try { if (Object.keys(kept).length) open().setItem(KEY, JSON.stringify(kept)); else open().removeItem(KEY) } catch { /* as above */ }
}

export function dropRun(open: OpenStore, of: SessionOf) {
  const kept = held(open, of.date)
  delete kept[slot(of)]
  hold(open, kept)
}

/** `drills` is the number the check-in will record, so a session saved later claims the same. */
export function keepRun(open: OpenStore, of: SessionOf, plans: Plans, saved: SavedRun & { drills: number }) {
  if (worth(saved.run, savedSteps(plans, saved))) hold(open, { ...held(open, of.date), [slot(of)]: { ...of, plan: planOf(plans), ...saved } })
}

export function readRun(open: OpenStore, of: SessionOf, plans: Plans): SavedRun | null {
  const kept = held(open, of.date)
  hold(open, kept)
  const row = kept[slot(of)]
  if (!row?.run || row.userId !== of.userId || row.plan !== planOf(plans)) return null
  const choice = { short: row.short === true, easier: row.easier === true }
  const { step, left, elapsed, done, finished } = row.run
  const run = { step, left, elapsed, done, finished }
  const steps = savedSteps(plans, choice)
  return fits(run, steps) && worth(run, steps) ? { ...choice, ended: row.ended === true, run } : null
}

/** A session of this day started here and not ended yet: nothing of it is in the database. */
export function underWay(open: OpenStore, of: SessionOf): boolean {
  const row = held(open, of.date)[slot(of)]
  return row?.userId === of.userId && row.ended !== true
}

/** This person's ended sessions that never reached the database, the oldest first. */
export function unsavedRuns(open: OpenStore, userId: string, today: string): Unsaved[] {
  return Object.values(held(open, today))
    .filter(row => row.userId === userId && row.ended === true && within(row.run?.elapsed, 1, MAX_SECONDS) && within(row.drills, 0, MAX_DRILLS))
    .map(row => ({ userId, enrollmentId: row.enrollmentId, date: row.date, seconds: row.run.elapsed, drills: row.drills }))
    .sort((a, b) => a.date.localeCompare(b.date))
}
