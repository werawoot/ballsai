import type { OpenStore } from './first-try'
import { guidedSummary, type GuidedRun, type sessionPlans, type Step } from './guided-run'

// A guided session under way, kept on this phone (owner, 25 Dec 2026): a reload, the back button or a
// phone that drops the tab no longer loses it. One session at a time, never sent anywhere, and
// offered again only to the same person, for the same enrolment, on the same day and against the same
// plan. The time away is not counted: the run comes back paused where its timer stopped.
export type SessionOf = { userId: string; enrollmentId: string; date: string }
export type SavedRun = { short: boolean; easier: boolean; run: GuidedRun }
type Plans = Pick<ReturnType<typeof sessionPlans>, 'full' | 'easier' | 'short'>

/** A getter, because reading window.localStorage itself throws where storage is blocked. */
export const deviceStore: OpenStore = () => window.localStorage

const KEY = 'doensai.session'
const MAX_SECONDS = 14400 // SQL123's limit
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

export function dropRun(open: OpenStore) {
  try { open().removeItem(KEY) } catch { /* storage blocked: nothing was kept */ }
}

export function keepRun(open: OpenStore, of: SessionOf, plans: Plans, saved: SavedRun) {
  if (!worth(saved.run, savedSteps(plans, saved))) return
  try { open().setItem(KEY, JSON.stringify({ ...of, plan: planOf(plans), ...saved })) } catch { /* storage blocked: the session goes on, only a reload loses it */ }
}

export function readRun(open: OpenStore, of: SessionOf, plans: Plans): SavedRun | null {
  try {
    const kept = JSON.parse(open().getItem(KEY) ?? 'null') as (SessionOf & SavedRun & { plan: string }) | null
    // Yesterday's is of no use to anyone; today's may belong to someone else on this phone, so it stays.
    if (kept && !(kept.date >= of.date)) dropRun(open)
    if (!kept || kept.userId !== of.userId || kept.enrollmentId !== of.enrollmentId || kept.date !== of.date || kept.plan !== planOf(plans)) return null
    const choice = { short: kept.short === true, easier: kept.easier === true }
    const { step, left, elapsed, done, finished } = kept.run
    const run = { step, left, elapsed, done, finished }
    const steps = savedSteps(plans, choice)
    return fits(run, steps) && worth(run, steps) ? { ...choice, run } : null
  } catch { return null }
}
