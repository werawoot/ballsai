// The guided session after sign-up (owner, 12 Dec 2026: "เริ่มจอฝึกสด"; ADR-017 decision 9): one
// drill at a time, each set timed, the next starting by itself, skip and pause. Kept free of React
// so every rule here is tested directly.
//
// A drill's dose is free text written for people ("4 × 30 วินาที พัก 30 วินาที"). Its seconds are the
// length of one set. The number of sets is read only from a leading "N ×" in the English dose,
// and a rest only from an explicit "N s rest"; anything else is one set and no rest, so the app
// never times more than the content says (AGENTS.md rule 8).

export type GuidedDrill = { seconds: number; doseEn: string }
export type Step = { drill: number; set: number; sets: number; seconds: number; rest: boolean }
export type GuidedRun = { step: number; left: number; elapsed: number; done: readonly number[]; finished: boolean }

const MAX_SETS = 10

/** The sets as the dose writes them, before "each leg" doubles them; an easier session has one less. */
export function writtenSets(doseEn: string, easier = false): { sets: number; eachSide: boolean } {
  const sets = Number(/^\s*(\d+)\s*×/.exec(doseEn)?.[1] ?? 1)
  return { sets: easier ? Math.max(1, sets - 1) : sets, eachSide: /\beach (leg|side)\b/.test(doseEn) }
}

/**
 * Sets and rest from the English dose: "4 × 30 s, 30 s rest" is 4 sets with 30 s between them, and
 * "2 × 30 s each leg" is 2 sets on each leg, 4 in all. An easier session has one set less on each
 * side, never fewer than one.
 */
export function doseShape(doseEn: string, easier = false): { sets: number; rest: number } {
  const written = writtenSets(doseEn, easier)
  const sets = written.sets * (written.eachSide ? 2 : 1)
  const rest = Number(/(\d+)\s*s rest/.exec(doseEn)?.[1] ?? 0)
  return { sets: Math.min(MAX_SETS, Math.max(1, sets)), rest: Math.max(0, rest) }
}

/** Every timed step of a session, in order: each set, with a rest between sets where the dose says so. */
export function buildSteps(drills: readonly GuidedDrill[], easier = false): Step[] {
  const steps: Step[] = []
  drills.forEach((drill, index) => {
    const { sets, rest } = doseShape(drill.doseEn, easier)
    for (let set = 1; set <= sets; set++) {
      steps.push({ drill: index, set, sets, seconds: Math.max(1, drill.seconds), rest: false })
      if (rest > 0 && set < sets) steps.push({ drill: index, set, sets, seconds: rest, rest: true })
    }
  })
  return steps
}

/** About five minutes, for a day with little time. */
export const SHORT_SECONDS = 300

/** The short session: the programme's first drills in order, one set each (one per side), until the
 * next drill would pass five minutes. */
export function shortSteps(drills: readonly GuidedDrill[]): Step[] {
  const steps: Step[] = []
  let total = 0
  for (const [index, drill] of drills.entries()) {
    const sets = writtenSets(drill.doseEn).eachSide ? 2 : 1
    const seconds = Math.max(1, drill.seconds)
    if (steps.length > 0 && total + seconds * sets > SHORT_SECONDS) break
    for (let set = 1; set <= sets; set++) steps.push({ drill: index, set, sets, seconds, rest: false })
    total += seconds * sets
  }
  return steps
}

/** The plans a session opens with: the full one, or the easier one after "very hard", and the short
 * one. /today and the session both ask here, so they show the same minutes. */
export function sessionPlans(drills: readonly GuidedDrill[], lastEffort: number | null | undefined) {
  const full = buildSteps(drills)
  const easier = buildSteps(drills, true)
  const short = shortSteps(drills)
  // Nothing to ease when every drill is one set already.
  const canEase = wantsEasier(lastEffort) && easier.length < full.length
  return { full, easier, short, canEase, first: canEase ? easier : full }
}

/** A plan's length in whole minutes, never less than the timer runs. */
export const stepMinutes = (steps: readonly Step[]) => Math.ceil(steps.reduce((sum, step) => sum + step.seconds, 0) / 60)

/** After a one-set plan: the finished drills the programme itself writes as a single set. The others
 * were not done in full, so they are not recorded as done (AGENTS.md rule 8). */
export function wholeDrills(run: GuidedRun, steps: readonly Step[], drills: readonly GuidedDrill[]) {
  const done = new Set(run.done)
  return drills.filter((drill, index) => {
    const own = steps.flatMap((step, position) => step.drill === index ? [position] : [])
    return writtenSets(drill.doseEn).sets === 1 && own.length > 0 && own.every(position => done.has(position))
  }).length
}

export const startGuided = (steps: readonly Step[]): GuidedRun =>
  ({ step: 0, left: steps[0]?.seconds ?? 0, elapsed: 0, done: [], finished: steps.length === 0 })

/** One second: the step counts down, and at zero it is done and the next one starts by itself. */
export function tickGuided(run: GuidedRun, steps: readonly Step[]): GuidedRun {
  if (run.finished) return run
  const left = run.left - 1
  const elapsed = run.elapsed + 1
  if (left > 0) return { ...run, left, elapsed }
  const done = [...run.done, run.step]
  const next = run.step + 1
  if (next >= steps.length) return { ...run, left: 0, elapsed, done, finished: true }
  return { step: next, left: steps[next].seconds, elapsed, done, finished: false }
}

/**
 * The athlete says this set is done before its time is up (a drill counted in reps, "8 times"): the
 * set counts as done, only the time that ran is counted, and the next step starts.
 */
export function finishStep(run: GuidedRun, steps: readonly Step[]): GuidedRun {
  if (run.finished) return run
  const done = [...run.done, run.step]
  const next = run.step + 1
  if (next >= steps.length) return { ...run, left: 0, done, finished: true }
  return { ...run, step: next, left: steps[next].seconds, done }
}

/** Skip the rest of this drill (its remaining sets and rests); the skipped time is not counted. */
export function skipDrill(run: GuidedRun, steps: readonly Step[]): GuidedRun {
  if (run.finished) return run
  const drill = steps[run.step]?.drill
  let next = run.step + 1
  while (next < steps.length && steps[next].drill === drill) next++
  if (next >= steps.length) return { ...run, left: 0, finished: true }
  return { ...run, step: next, left: steps[next].seconds }
}

/**
 * What a session records: the seconds the timer ran, and the drills done. A drill is done when
 * every one of its sets ran to the end; a skipped or unfinished set means it is not.
 */
export function guidedSummary(run: GuidedRun, steps: readonly Step[], drillCount: number) {
  const done = new Set(run.done)
  let drillsDone = 0
  for (let drill = 0; drill < drillCount; drill++) {
    const sets = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.drill === drill && !step.rest)
    if (sets.length > 0 && sets.every(({ index }) => done.has(index))) drillsDone++
  }
  return { seconds: run.elapsed, drillsDone }
}

/** The effort answers after a session (ADR-017 decision 9): how hard it felt, 1 to 4. Never pain. */
export const EFFORT_LEVELS = [1, 2, 3, 4] as const
export type Effort = (typeof EFFORT_LEVELS)[number]

/**
 * "Very hard" last time offers an easier session: one set less per drill. The app only ever lowers a
 * session by itself; doing more than the programme says waits for a coach's review.
 */
export const wantsEasier = (lastEffort: number | null | undefined) => lastEffort === 4
