import { describe, expect, it } from 'vitest'
import { programmeAfter, programmeEnd } from '@/lib/training/programme-end'
import { sessionDates, trainingProgress } from '@/lib/training/schedule'
import { getProgram } from '@/lib/training/content'

// What happens when the eight weeks are over (owner, 25 Dec 2026). Before this, /today called every
// day after them a rest day, for the person who did every session and for the one who came back late.
const plan = { start: '2026-10-05', weekdays: [0, 3], weeks: 8 } // a Monday; the last session is Thursday 26 November
const every = sessionDates(plan.start, plan.weekdays, plan.weeks)
const at = (today: string, checkins: string[], from = plan) => trainingProgress({ ...from, checkins, today })

describe('when a programme has ended', () => {
  it('runs while a planned session is still to come, however many were missed', () => {
    expect(programmeEnd(at('2026-10-05', []))).toBeNull()
    expect(programmeEnd(at('2026-11-24', []))).toBeNull()
    expect(programmeEnd(at('2026-11-26', every.slice(0, 15)))).toBeNull()
  })

  it('is completed the moment its last session is recorded, and stays so', () => {
    expect(programmeEnd(at('2026-11-26', every))).toBe('completed')
    expect(programmeEnd(at('2026-12-25', every))).toBe('completed')
  })

  it('is over, not completed, when sessions were missed', () => {
    expect(programmeEnd(at('2026-12-25', every.slice(0, 3)))).toBe('over')
    expect(programmeEnd(at('2026-12-25', []))).toBe('over')
    expect(programmeEnd(at('2026-11-26', every.slice(1)))).toBe('over')
  })

  it('still runs in its last week while a missed session can be made up', () => {
    // Thursday 26 November missed: Friday to Sunday can make it up, Monday cannot.
    expect(programmeEnd(at('2026-11-28', every.slice(0, 15)))).toBeNull()
    expect(programmeEnd(at('2026-11-28', [...every.slice(0, 15), '2026-11-28']))).toBe('completed')
    expect(programmeEnd(at('2026-11-30', every.slice(0, 15)))).toBe('over')
  })

  it('never counts a ninth week of eight for someone who started mid-week', () => {
    const midWeek = { start: '2026-10-07', weekdays: [0, 3], weeks: 8 } // a Wednesday: the last session is Monday 30 November
    const last = sessionDates(midWeek.start, midWeek.weekdays, midWeek.weeks).at(-1)!
    expect(last).toBe('2026-11-30')
    expect(at(last, [], midWeek).week).toBe(8)
    expect(programmeEnd(at(last, [], midWeek))).toBeNull()
  })
})

describe('what comes after it', () => {
  const warmUp = getProgram('u10-foundation-01')!
  const game = getProgram('u14-game-skills-01')!

  it('is another programme of the age that a person may start alone', () => {
    expect(programmeAfter(warmUp, 12)?.id).toBe('u10-ball-mastery-01')
    expect(programmeAfter(game, 15)?.id).toBe('u14-prevention-01')
    expect(programmeAfter(game, 30)?.id).toBe('u14-prevention-01')
  })

  it('follows the person who has grown into the next age band', () => {
    expect(programmeAfter(warmUp, 14)?.id).toBe('u14-prevention-01')
  })

  it('stays in the programme\'s own band when the age is not known', () => {
    expect(programmeAfter(warmUp, null)?.id).toBe('u10-ball-mastery-01')
  })

  it('is never one only a coach may start', () => {
    for (const age of [16, 17, 40]) expect(programmeAfter(game, age)?.access).toBe('solo')
  })
})
