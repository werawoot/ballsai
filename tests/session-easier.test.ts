import { describe, expect, it } from 'vitest'
import { TRAINING_PROGRAMS, sessionDrills } from '@/lib/training/content'
import { buildSteps, doseShape, wantsEasier, writtenSets } from '@/lib/training/guided-run'

// "Very hard" last time makes the next session one set shorter per drill. Only ever less than the
// programme: doing more than it says waits for a coach (docs/training/coach-review-pack.md).
describe('an easier session after "very hard"', () => {
  it('is only for the answer 4', () => {
    expect([null, undefined, 1, 2, 3, 4].map(wantsEasier)).toEqual([false, false, false, false, false, true])
  })

  it('takes one set off each side, never the last one, and keeps the rest', () => {
    expect(doseShape('4 × 30 s, 30 s rest', true)).toEqual({ sets: 3, rest: 30 })
    expect(doseShape('2 × 30 s each leg', true)).toEqual({ sets: 2, rest: 0 })
    expect(doseShape('3 × 20–30 s each side', true)).toEqual({ sets: 4, rest: 0 })
    expect(doseShape('2 min', true)).toEqual({ sets: 1, rest: 0 })
  })

  it('names the sets as the dose does, per side where it says each leg', () => {
    expect(writtenSets('3 × 30 s each leg', true)).toEqual({ sets: 2, eachSide: true })
    expect(writtenSets('4 rounds', true)).toEqual({ sets: 1, eachSide: false })
  })

  it.each(TRAINING_PROGRAMS.filter(program => sessionDrills(program).length > 0).map(program => [program.id, program]))('%s: keeps every drill and is never longer', (_id, program) => {
    const drills = sessionDrills(program).map(drill => ({ seconds: drill.seconds, doseEn: drill.dose.en }))
    const time = (easier: boolean) => buildSteps(drills, easier).reduce((sum, step) => sum + step.seconds, 0)
    expect(new Set(buildSteps(drills, true).map(step => step.drill)).size).toBe(drills.length)
    expect(time(true)).toBeLessThanOrEqual(time(false))
  })
})
