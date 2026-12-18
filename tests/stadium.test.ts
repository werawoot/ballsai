import { describe, expect, it } from 'vitest'
import { historyWeek, lastSeven, timedDay } from '@/lib/training/stadium'

describe('recorded stadium stats', () => {
  const date = '2026-01-01'
  const training = { available: true, enrollments: [], checkins: { a: [date], b: [date] }, seconds: { a: { [date]: 32 }, b: { [date]: 40 } } }
  it('combines programme times without rounding or substituting planned minutes', () => {
    expect(timedDay(training, date)).toBe(72)
    expect(timedDay({ ...training, seconds: { a: training.seconds.a } }, date)).toBeNull()
    expect(timedDay({ ...training, available: false }, date)).toBeNull()
  })
  it('ends on the Bangkok date across a year boundary', () => {
    const days = lastSeven(training, date)
    expect(days.map(day => day.weekday)).toEqual([5,6,0,1,2,3,4])
    expect(days.map(day => day.seconds)).toEqual([0,0,0,0,0,0,72])
  })
})

it('distinguishes legacy checkins from days without a session', () => {
  const week = historyWeek([
    { enrollment_id: 'a', session_date: '2026-01-02' },
    { enrollment_id: 'a', session_date: '2026-01-03', seconds_trained: 69 },
  ], '2026-01-03')
  expect(week.map(day => day.seconds)).toEqual([0,0,0,0,0,null,69])
})
