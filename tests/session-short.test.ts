import { describe, expect, it } from 'vitest'
import { TRAINING_PROGRAMS, sessionDrills } from '@/lib/training/content'
import { lastEffort } from '@/lib/training/data'
import { buildSteps, SHORT_SECONDS, sessionPlans, shortSteps, stepMinutes, wholeDrills } from '@/lib/training/guided-run'

// "วันนี้มีเวลาน้อย" (owner, 24 Dec 2026): the programme's own first drills, one set each, in about
// five minutes. Only ever less than the programme, so it asks nothing new of anyone.
const timed = (program: (typeof TRAINING_PROGRAMS)[number]) => sessionDrills(program).map(drill => ({ seconds: drill.seconds, doseEn: drill.dose.en }))

describe('the short session', () => {
  it.each(TRAINING_PROGRAMS.filter(program => sessionDrills(program).length > 0).map(program => [program.id, program]))('%s: the first drills in order, one set (each side), within five minutes and shorter than the full one', (_id, program) => {
    const drills = timed(program)
    const steps = shortSteps(drills)
    const seconds = steps.reduce((sum, step) => sum + step.seconds, 0)
    const used = [...new Set(steps.map(step => step.drill))]
    expect(used).toEqual(used.map((_, index) => index))
    expect(seconds).toBeLessThanOrEqual(SHORT_SECONDS)
    expect(seconds).toBeLessThan(buildSteps(drills).reduce((sum, step) => sum + step.seconds, 0))
    expect(steps.some(step => step.rest)).toBe(false)
  })

  it('does both legs, and always has at least one drill', () => {
    expect(shortSteps([{ seconds: 30, doseEn: '3 × 30 s each leg' }]).map(step => [step.set, step.sets])).toEqual([[1, 2], [2, 2]])
    expect(shortSteps([{ seconds: 900, doseEn: '15 min' }, { seconds: 10, doseEn: '10 s' }])).toHaveLength(1)
  })

  it('claims only the drills the programme writes as one set', () => {
    const drills = [{ seconds: 30, doseEn: '4 × 30 s' }, { seconds: 60, doseEn: '4 rounds' }]
    const steps = shortSteps(drills)
    expect(wholeDrills({ step: 1, left: 0, elapsed: 90, done: [0, 1], finished: true }, steps, drills)).toBe(1)
  })

  it('rounds minutes up, so the page never promises less than the timer', () => {
    expect(stepMinutes([{ drill: 0, set: 1, sets: 1, seconds: 61, rest: false }])).toBe(2)
  })

  it('opens the easier plan after "very hard", for the page and the session alike', () => {
    const drills = [{ seconds: 60, doseEn: '4 × 60 s' }]
    expect(stepMinutes(sessionPlans(drills, 4).first)).toBe(3)
    expect(stepMinutes(sessionPlans(drills, 3).first)).toBe(4)
    expect(sessionPlans([{ seconds: 60, doseEn: '1 min' }], 4).canEase).toBe(false)
  })
})

describe('how hard the last session felt', () => {
  const training = { available: true, enrollments: [], checkins: { a: ['2026-12-20', '2026-12-22', '2026-12-24'] }, efforts: { a: { '2026-12-20': 2, '2026-12-22': 4, '2026-12-24': 1 } } }
  it('is the last one before today, and nothing without an answer', () => {
    expect(lastEffort(training, 'a', '2026-12-24')).toBe(4)
    expect(lastEffort({ ...training, efforts: { a: { '2026-12-20': 4 } } }, 'a', '2026-12-24')).toBeNull()
    expect(lastEffort(training, 'b', '2026-12-24')).toBeNull()
  })
})
