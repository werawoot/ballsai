import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countsThisWeek, trainingProgress } from '@/lib/training/schedule'
import { dropTry, holdsTry, keepTry, readTry } from '@/lib/training/first-try'

// Train first, sign up after (owner, ADR-017 decision 3): the first try is kept on this device only
// when the person taps "sign up", for the same programme on the same day, and offered once.
const store = () => {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) }, removeItem: (key: string) => { map.delete(key) }, map }
}
const tried = { programId: 'u10-foundation-01', date: '2026-12-23', seconds: 200, drills: 5 }

describe('the first try kept for sign-up', () => {
  it('comes back for the same programme on the same day', () => {
    const s = store()
    keepTry(() => s, tried)
    expect(readTry(() => s, tried.programId, tried.date)).toEqual(tried)
  })

  it('is known to be in this tab, so nobody is sent to another browser without being told', () => {
    const s = store()
    expect(holdsTry(() => s)).toBe(false)
    keepTry(() => s, tried)
    expect(holdsTry(() => s)).toBe(true)
    expect(holdsTry(() => { throw new Error('storage blocked') })).toBe(false)
  })

  it('is not offered for another programme or another day', () => {
    const s = store()
    keepTry(() => s, tried)
    expect(readTry(() => s, 'u14-prevention-01', tried.date)).toBeNull()
    expect(readTry(() => s, tried.programId, '2026-12-24')).toBeNull()
  })

  it('keeps nothing when no drill was finished, and forgets an older try then', () => {
    const s = store()
    keepTry(() => s, tried)
    keepTry(() => s, { ...tried, drills: 0 })
    expect(s.map.size).toBe(0)
  })

  it('refuses numbers the database would refuse', () => {
    for (const bad of [{ seconds: -1 }, { seconds: 14401 }, { seconds: 1.5 }, { drills: 0 }, { drills: 51 }, { seconds: '200' }]) {
      const s = store()
      s.setItem('doensai.first-try', JSON.stringify({ ...tried, ...bad }))
      expect(readTry(() => s, tried.programId, tried.date), JSON.stringify(bad)).toBeNull()
    }
    const s = store()
    s.setItem('doensai.first-try', '{broken')
    expect(readTry(() => s, tried.programId, tried.date)).toBeNull()
  })

  it('never breaks a page where storage is blocked', () => {
    const blocked = () => { throw new Error('blocked') }
    expect(() => keepTry(blocked, tried)).not.toThrow()
    expect(readTry(blocked, tried.programId, tried.date)).toBeNull()
    expect(() => dropTry(blocked)).not.toThrow()
  })

  // Review, 23 Dec 2026: a shared phone may hold someone else's try, so it is never ticked for them.
  it('is counted only when the person ticks it', () => {
    expect(readFileSync('app/training/[programId]/start/ScheduleForm.tsx', 'utf8')).toMatch(/\[countTry, setCountTry\] = useState\(false\)/)
  })

  // Review, 23 Dec 2026: signing up on a Sunday with Mon + Thu saved a row that counted as 0 of 16.
  it('can be counted only while the schedule has a day left this week, and then it does count', () => {
    const done = (weekdays: number[], today: string) => trainingProgress({ start: today, weekdays, weeks: 8, checkins: [today], today }).done
    for (let day = 21; day <= 27; day++) for (const weekdays of [[0, 3], [1, 4], [2, 5], [3, 6]]) {
      const today = `2026-12-${day}`
      expect(done(weekdays, today), `${today} ${weekdays}`).toBe(countsThisWeek(weekdays, today) ? 1 : 0)
    }
  })

  it('is written only by the tap on "sign up"', () => {
    const flow = readFileSync('app/training/try/TryFlow.tsx', 'utf8')
    expect(flow.match(/keepTry\(/g)).toHaveLength(1)
    expect(flow).toMatch(/onClick=\{\(\) => keepTry\(/)
  })
})
