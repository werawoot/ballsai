import { describe, expect, it } from 'vitest'
import { finishStep, sessionPlans, skipDrill, startGuided, tickGuided, type GuidedRun } from '@/lib/training/guided-run'
import { dropRun, keepRun, readRun, underWay, unsavedRuns, type SessionOf } from '@/lib/training/saved-run'

// A session under way survives a reload, the back button and a phone that drops the tab (owner,
// 25 Dec 2026): it is kept on this phone only, and offered again only to the same person, for the
// same enrolment, on the same day, against the same plan. One that was finished but never reached the
// database is offered for as long as the database takes it: six days (sql/63).
const drills = [{ seconds: 120, doseEn: '2 min' }, { seconds: 30, doseEn: '3 × 30 s, 30 s rest' }, { seconds: 20, doseEn: '2 × 20 s' }]
const plans = sessionPlans(drills, null)
const mine: SessionOf = { userId: 'me', enrollmentId: 'e1', date: '2026-12-25' }
const memory = () => {
  const rows = new Map<string, string>()
  return { rows, open: () => ({ getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => { rows.set(key, value) }, removeItem: (key: string) => { rows.delete(key) } }) }
}
type Open = ReturnType<typeof memory>['open']
const blocked = () => { throw new Error('storage blocked') }
const trained = (seconds: number) => { let next = startGuided(plans.full); for (let i = 0; i < seconds; i++) next = tickGuided(next, plans.full); return next }
const whole = () => { let next = startGuided(plans.full); while (!next.finished) next = tickGuided(next, plans.full); return next }
const keep = (open: Open, of: SessionOf, run: GuidedRun, more: { short?: boolean; ended?: boolean; drills?: number } = {}) => keepRun(open, of, plans, { short: false, easier: false, ended: false, drills: 0, run, ...more })
const elapsed = (open: Open, of: SessionOf) => readRun(open, of, plans)?.run.elapsed

describe('a session kept on the phone', () => {
  it('comes back exactly where it stopped', () => {
    const { open } = memory()
    keep(open, mine, trained(135))
    expect(readRun(open, mine, plans)).toEqual({ short: false, easier: false, ended: false, run: trained(135) })
  })

  it('comes back when it is finished and not saved yet', () => {
    const { open } = memory()
    let done = startGuided(plans.short)
    while (!done.finished) done = finishStep(done, plans.short)
    keep(open, mine, done, { short: true, ended: true })
    expect(readRun(open, mine, plans)).toMatchObject({ short: true, ended: true, run: { finished: true } })
  })

  it('is kept beside another one: starting or saving one leaves the other', () => {
    const { open } = memory()
    const other = { ...mine, enrollmentId: 'e2' }, brother = { ...mine, userId: 'my brother', enrollmentId: 'e3' }
    keep(open, mine, trained(10))
    keep(open, other, trained(20))
    keep(open, brother, trained(30))
    dropRun(open, other)
    expect([mine, other, brother].map(who => elapsed(open, who))).toEqual([10, undefined, 30])
  })

  it('is not offered to someone else on a shared phone, for another programme, or on another day', () => {
    const { open } = memory()
    keep(open, mine, trained(10))
    expect(readRun(open, { ...mine, userId: 'my brother' }, plans)).toBeNull()
    expect(readRun(open, { ...mine, enrollmentId: 'e2' }, plans)).toBeNull()
    expect(elapsed(open, mine)).toBe(10)
    expect(readRun(open, { ...mine, date: '2026-12-26' }, plans)).toBeNull()
  })

  it('leaves the phone once its day is over, but today\'s is not cleared by someone else', () => {
    const { open, rows } = memory()
    keep(open, mine, trained(10))
    readRun(open, { ...mine, userId: 'my brother' }, plans)
    expect(rows.size).toBe(1)
    readRun(open, { ...mine, date: '2026-12-26' }, plans)
    expect(rows.size).toBe(0)
  })

  it('is dropped when the programme changed under it', () => {
    const { open } = memory()
    keep(open, mine, trained(10))
    expect(readRun(open, mine, sessionPlans(drills.slice(0, 2), null))).toBeNull()
  })

  it('keeps nothing before the first second or the first finished set', () => {
    const { open, rows } = memory()
    keep(open, mine, startGuided(plans.full))
    expect(rows.size).toBe(0)
    keep(open, mine, finishStep(startGuided(plans.full), plans.full))
    expect(readRun(open, mine, plans)?.run.done).toEqual([0])
  })

  it('does not keep a session that only skipped', () => {
    const { open, rows } = memory()
    keep(open, mine, skipDrill(startGuided(plans.full), plans.full))
    expect(rows.size).toBe(0)
  })

  it('never offers to save a session that ended without one whole drill', () => {
    const { open } = memory()
    keep(open, mine, trained(5))
    let ended = trained(5)
    while (!ended.finished) ended = skipDrill(ended, plans.full)
    keep(open, mine, ended)
    expect(readRun(open, mine, plans)?.run).toEqual(trained(5))
    expect(unsavedRuns(open, 'me', mine.date)).toEqual([])
  })

  it('goes once it is saved', () => {
    const { open } = memory()
    keep(open, mine, trained(10))
    dropRun(open, mine)
    expect(readRun(open, mine, plans)).toBeNull()
  })

  it('claims no more than the plan holds, whatever was written on the phone', () => {
    const tampered: Partial<GuidedRun>[] = [{ elapsed: 999_999 }, { elapsed: -1 }, { elapsed: 1.5 }, { step: 99 }, { step: -1 }, { left: 500 }, { left: 0 }, { done: [0, 0] }, { done: [99] }, { done: 'all' as never }, { finished: 'yes' as never }]
    for (const change of tampered) {
      const { open, rows } = memory()
      keep(open, mine, trained(135))
      const [[key, value]] = rows
      const [[slot, row]] = Object.entries(JSON.parse(value)) as [string, { run: GuidedRun }][]
      rows.set(key, JSON.stringify({ [slot]: { ...row, run: { ...row.run, ...change } } }))
      expect(readRun(open, mine, plans), JSON.stringify(change)).toBeNull()
    }
  })

  it('never breaks training when the phone blocks storage or holds something else', () => {
    expect(() => keep(blocked, mine, trained(10))).not.toThrow()
    expect(() => dropRun(blocked, mine)).not.toThrow()
    expect(readRun(blocked, mine, plans)).toBeNull()
    expect(unsavedRuns(blocked, 'me', mine.date)).toEqual([])
    for (const text of ['not json', 'null', '[]', '{}', '"text"', '{"e1 2026-12-25":null}', '{"e1 2026-12-25":{"date":"2026-12-25","userId":"me","enrollmentId":"e1","run":null}}']) {
      const { open, rows } = memory()
      keep(open, mine, trained(10))
      rows.set([...rows.keys()][0], text)
      expect(readRun(open, mine, plans), text).toBeNull()
      expect(unsavedRuns(open, 'me', mine.date), text).toEqual([])
      // And the next second of training is kept again.
      keep(open, mine, trained(11))
      expect(elapsed(open, mine), text).toBe(11)
    }
  })
})

describe('a session still under way when its programme is about to be stopped', () => {
  it('is known on its own day to the person who started it, until it ends', () => {
    const { open } = memory()
    expect(underWay(open, mine)).toBe(false)
    keep(open, mine, trained(10))
    expect(underWay(open, mine)).toBe(true)
    for (const other of [{ userId: 'my brother' }, { enrollmentId: 'e2' }, { date: '2026-12-26' }]) expect(underWay(open, { ...mine, ...other }), JSON.stringify(other)).toBe(false)
    // Ended, it is one to save first (unsavedRuns).
    keep(open, mine, whole(), { ended: true, drills: 3 })
    expect(underWay(open, mine)).toBe(false)
    expect(underWay(blocked, mine)).toBe(false)
  })
})

describe('a finished session that never reached the database', () => {
  it('is offered on the days after, with its own date and numbers, until the database would refuse it', () => {
    const { open } = memory()
    const run = whole()
    keep(open, mine, run, { ended: true, drills: 3 })
    const row = { ...mine, seconds: run.elapsed, drills: 3 }
    for (const today of ['2026-12-25', '2026-12-26', '2026-12-31']) expect(unsavedRuns(open, 'me', today), today).toEqual([row])
    expect(unsavedRuns(open, 'me', '2027-01-01')).toEqual([])
  })

  it('is offered too when the person ended it before the last drill', () => {
    const { open } = memory()
    keep(open, mine, trained(135), { ended: true, drills: 1 })
    expect(readRun(open, mine, plans)?.ended).toBe(true)
    expect(unsavedRuns(open, 'me', '2026-12-27')).toEqual([{ ...mine, seconds: 135, drills: 1 }])
  })

  it('is not replaced by the next session of the same programme', () => {
    const { open } = memory()
    keep(open, mine, whole(), { ended: true, drills: 3 })
    const tomorrow = { ...mine, date: '2026-12-26' }
    keep(open, tomorrow, trained(10))
    expect(unsavedRuns(open, 'me', tomorrow.date).map(item => item.date)).toEqual([mine.date])
    dropRun(open, mine)
    expect(unsavedRuns(open, 'me', tomorrow.date)).toEqual([])
    expect(elapsed(open, tomorrow)).toBe(10)
  })

  it('belongs to the person who trained, and an unfinished one is never offered as finished', () => {
    const { open } = memory()
    keep(open, mine, whole(), { ended: true, drills: 3 })
    keep(open, { ...mine, enrollmentId: 'e2' }, trained(10))
    expect(unsavedRuns(open, 'my brother', mine.date)).toEqual([])
    expect(unsavedRuns(open, 'me', mine.date)).toHaveLength(1)
  })

  it('holds only numbers the database takes', () => {
    for (const change of [{ drills: 51 }, { drills: -1 }, { drills: '3' }, { run: { elapsed: 14401 } }, { run: { elapsed: 0 } }]) {
      const { open, rows } = memory()
      keep(open, mine, whole(), { ended: true, drills: 3 })
      const [[key, value]] = rows
      const [[slot, row]] = Object.entries(JSON.parse(value)) as [string, object][]
      rows.set(key, JSON.stringify({ [slot]: { ...row, ...change } }))
      expect(unsavedRuns(open, 'me', mine.date), JSON.stringify(change)).toEqual([])
    }
  })
})
