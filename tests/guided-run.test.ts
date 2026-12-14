import { describe, expect, it } from 'vitest'
import { TRAINING_PROGRAMS, sessionDrills } from '@/lib/training/content'
import { buildSteps, doseShape, finishStep, guidedSummary, skipDrill, startGuided, tickGuided, type GuidedRun, type Step } from '@/lib/training/guided-run'

const run = (state: GuidedRun, steps: Step[], seconds: number) => {
  let next = state
  for (let i = 0; i < seconds; i++) next = tickGuided(next, steps)
  return next
}

describe('reading the dose', () => {
  it('takes sets only from a leading "N ×" (twice for each leg or side) and rest only from "N s rest"', () => {
    expect(doseShape('4 × 30 s, 30 s rest')).toEqual({ sets: 4, rest: 30 })
    expect(doseShape('2 × 30 s each leg')).toEqual({ sets: 4, rest: 0 })
    expect(doseShape('3 × 20–30 s each side')).toEqual({ sets: 6, rest: 0 })
    expect(doseShape('3 × 20–30 s')).toEqual({ sets: 3, rest: 0 })
    expect(doseShape('2 min')).toEqual({ sets: 1, rest: 0 })
    expect(doseShape('4 rounds')).toEqual({ sets: 1, rest: 0 })
    expect(doseShape('6 sprints')).toEqual({ sets: 1, rest: 0 })
  })

  it('never times more than ten sets', () => {
    expect(doseShape('40 × 5 s').sets).toBe(10)
  })

  // Every programme's guided session, against the minutes it promises: the timed sets never run
  // longer than the programme says, so the app does not stretch a session the content did not write.
  it.each(TRAINING_PROGRAMS.filter(program => sessionDrills(program).length > 0).map(program => [program.id, program]))('%s: the timed sets fit the programme minutes', (_id, program) => {
    const steps = buildSteps(sessionDrills(program).map(drill => ({ seconds: drill.seconds, doseEn: drill.dose.en })))
    const total = steps.reduce((sum, step) => sum + step.seconds, 0)
    expect(steps.length).toBeGreaterThan(0)
    expect(total).toBeLessThanOrEqual(program.minutes * 60)
  })
})

describe('the guided run', () => {
  const steps = buildSteps([{ seconds: 3, doseEn: '2 × 3 s, 2 s rest' }, { seconds: 4, doseEn: '4 times' }])

  it('lays out set, rest, set, then the next drill', () => {
    expect(steps.map(step => `${step.drill}:${step.rest ? 'rest' : step.set}`)).toEqual(['0:1', '0:rest', '0:2', '1:1'])
  })

  it('moves on by itself when a step reaches zero, and finishes after the last', () => {
    let state = startGuided(steps)
    state = run(state, steps, 3)
    expect(state.step).toBe(1)
    state = run(state, steps, 2 + 3 + 4)
    expect(state.finished).toBe(true)
    expect(guidedSummary(state, steps, 2)).toEqual({ seconds: 12, drillsDone: 2 })
  })

  it('skips the rest of a drill, and neither its time nor the drill counts as done', () => {
    let state = startGuided(steps)
    state = run(state, steps, 1)
    state = skipDrill(state, steps)
    expect(steps[state.step].drill).toBe(1)
    state = run(state, steps, 4)
    expect(state.finished).toBe(true)
    expect(guidedSummary(state, steps, 2)).toEqual({ seconds: 5, drillsDone: 1 })
  })

  it('counts a drill done only when every set ran to the end', () => {
    let state = startGuided(steps)
    state = run(state, steps, 3 + 2) // first set and the rest, not the second set
    state = skipDrill(state, steps)
    expect(guidedSummary(state, steps, 2).drillsDone).toBe(0)
  })

  it('finishes at once when skipping the last drill, and an empty session starts finished', () => {
    const one = buildSteps([{ seconds: 5, doseEn: '5 times' }])
    expect(skipDrill(startGuided(one), one).finished).toBe(true)
    expect(startGuided([]).finished).toBe(true)
  })

  // A drill counted in reps ("8 times"): the athlete taps done before the time is up.
  it('counts a set done early, with only the time that ran', () => {
    let state = startGuided(steps)
    state = run(state, steps, 2)
    state = finishStep(state, steps) // set 1 of drill 0, after 2 s
    state = finishStep(state, steps) // its rest
    state = finishStep(state, steps) // set 2
    state = finishStep(state, steps) // drill 1, the last step
    expect(state.finished).toBe(true)
    expect(guidedSummary(state, steps, 2)).toEqual({ seconds: 2, drillsDone: 2 })
  })

  it('does nothing more once finished', () => {
    const one = buildSteps([{ seconds: 1, doseEn: '1 time' }])
    const done = run(startGuided(one), one, 1)
    expect(tickGuided(done, one)).toBe(done)
    expect(skipDrill(done, one)).toBe(done)
  })
})
