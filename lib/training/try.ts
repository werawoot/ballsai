import { programsForBand, type Band, type Program } from './content'
import { orderForGoal, type TrainingGoal } from './goals'

// The first session without an account (owner, 3 Dec 2026: a first session anyone can try). Two answers,
// the age band and the goal, pick the programme; the timer then runs its solo drills one
// after another. Nothing here is stored; lib/training/first-try.ts keeps the result at sign-up.

/** The programme a first try runs: the band's solo programmes anyone may start, the ones
 * that fit the goal first. */
export function tryProgram(band: Band, goal: TrainingGoal | null): Program {
  const open = programsForBand(band).filter(program => program.access === 'solo' && !program.minAge)
  const program = orderForGoal(open, goal)[0]
  if (!program) throw new Error(`no solo programme for ${band}`)
  return program
}

/** `completed` counts the drills whose time ran out; a skipped drill is not one. */
export type Run = { index: number; left: number; elapsed: number; completed: number; finished: boolean }
type Timed = { seconds: number }

export const startRun = (drills: readonly Timed[]): Run => ({ index: 0, left: drills[0]?.seconds ?? 0, elapsed: 0, completed: 0, finished: drills.length === 0 })

/** One second of the session: the drill counts down, and at zero the next one starts by itself. */
export function tickRun(run: Run, drills: readonly Timed[]): Run {
  if (run.finished) return run
  const left = run.left - 1
  const elapsed = run.elapsed + 1
  if (left > 0) return { ...run, left, elapsed }
  const index = run.index + 1
  const completed = run.completed + 1
  if (index >= drills.length) return { index: run.index, left: 0, elapsed, completed, finished: true }
  return { index, left: drills[index].seconds, elapsed, completed, finished: false }
}

/** The next drill now; the skipped time is not counted as trained. */
export function skipRun(run: Run, drills: readonly Timed[]): Run {
  if (run.finished) return run
  const index = run.index + 1
  if (index >= drills.length) return { ...run, left: 0, finished: true }
  return { ...run, index, left: drills[index].seconds }
}

/** The time actually trained as m:ss, never rounded up. */
export function tryClock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
