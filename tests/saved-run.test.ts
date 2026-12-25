import { describe, expect, it } from 'vitest'
import { finishStep, sessionPlans, skipDrill, startGuided, tickGuided, type GuidedRun } from '@/lib/training/guided-run'
import { dropRun, keepRun, readRun, type SessionOf } from '@/lib/training/saved-run'

// A session under way survives a reload, the back button and a phone that drops the tab (owner,
// 25 Dec 2026): it is kept on this phone only, and offered again only to the same person, for the
// same enrolment, on the same day, against the same plan.
const drills = [{ seconds: 120, doseEn: '2 min' }, { seconds: 30, doseEn: '3 × 30 s, 30 s rest' }, { seconds: 20, doseEn: '2 × 20 s' }]
const plans = sessionPlans(drills, null)
const mine: SessionOf = { userId: 'me', enrollmentId: 'e1', date: '2026-12-25' }
const memory = () => {
  const rows = new Map<string, string>()
  return { rows, open: () => ({ getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => { rows.set(key, value) }, removeItem: (key: string) => { rows.delete(key) } }) }
}
const blocked = () => { throw new Error('storage blocked') }
const run = (seconds: number, from: GuidedRun = startGuided(plans.full)) => { let next = from; for (let i = 0; i < seconds; i++) next = tickGuided(next, plans.full); return next }
const choice = { short: false, easier: false }

describe('a session kept on the phone', () => {
  it('comes back exactly where it stopped', () => {
    const { open } = memory()
    const stopped = run(135)
    keepRun(open, mine, plans, { ...choice, run: stopped })
    expect(readRun(open, mine, plans)).toEqual({ ...choice, run: stopped })
  })

  it('comes back when it is finished and not saved yet', () => {
    const { open } = memory()
    let done = startGuided(plans.short)
    while (!done.finished) done = finishStep(done, plans.short)
    keepRun(open, mine, plans, { short: true, easier: false, run: done })
    expect(readRun(open, mine, plans)?.run.finished).toBe(true)
  })

  it('is not offered to someone else on a shared phone, for another programme, or on another day', () => {
    const { open } = memory()
    keepRun(open, mine, plans, { ...choice, run: run(10) })
    expect(readRun(open, { ...mine, userId: 'my brother' }, plans)).toBeNull()
    expect(readRun(open, { ...mine, enrollmentId: 'e2' }, plans)).toBeNull()
    expect(readRun(open, mine, plans)).not.toBeNull()
    expect(readRun(open, { ...mine, date: '2026-12-26' }, plans)).toBeNull()
  })

  it('leaves the phone once its day is over, but today\'s is not cleared by someone else', () => {
    const { open, rows } = memory()
    keepRun(open, mine, plans, { ...choice, run: run(10) })
    readRun(open, { ...mine, userId: 'my brother' }, plans)
    expect(rows.size).toBe(1)
    readRun(open, { ...mine, date: '2026-12-26' }, plans)
    expect(rows.size).toBe(0)
  })

  it('is dropped when the programme changed under it', () => {
    const { open } = memory()
    keepRun(open, mine, plans, { ...choice, run: run(10) })
    expect(readRun(open, mine, sessionPlans(drills.slice(0, 2), null))).toBeNull()
  })

  it('keeps nothing before the first second or the first finished set', () => {
    const { open, rows } = memory()
    keepRun(open, mine, plans, { ...choice, run: startGuided(plans.full) })
    expect(rows.size).toBe(0)
    keepRun(open, mine, plans, { ...choice, run: finishStep(startGuided(plans.full), plans.full) })
    expect(readRun(open, mine, plans)?.run.done).toEqual([0])
  })

  it('does not keep a session that only skipped', () => {
    const { open, rows } = memory()
    keepRun(open, mine, plans, { ...choice, run: skipDrill(startGuided(plans.full), plans.full) })
    expect(rows.size).toBe(0)
  })

  it('never offers to save a session that ended without one whole drill', () => {
    const { open } = memory()
    const early = run(5)
    keepRun(open, mine, plans, { ...choice, run: early })
    let ended = early
    while (!ended.finished) ended = skipDrill(ended, plans.full)
    keepRun(open, mine, plans, { ...choice, run: ended })
    expect(readRun(open, mine, plans)?.run).toEqual(early)
  })

  it('goes once it is saved', () => {
    const { open } = memory()
    keepRun(open, mine, plans, { ...choice, run: run(10) })
    dropRun(open)
    expect(readRun(open, mine, plans)).toBeNull()
  })

  it('claims no more than the plan holds, whatever was written on the phone', () => {
    const good = run(135)
    const tampered: Partial<GuidedRun>[] = [{ elapsed: 999_999 }, { elapsed: -1 }, { elapsed: 1.5 }, { step: 99 }, { step: -1 }, { left: 500 }, { left: 0 }, { done: [0, 0] }, { done: [99] }, { done: 'all' as never }, { finished: 'yes' as never }]
    for (const change of tampered) {
      const { open, rows } = memory()
      keepRun(open, mine, plans, { ...choice, run: good })
      const [[key, value]] = rows
      const row = JSON.parse(value)
      rows.set(key, JSON.stringify({ ...row, run: { ...row.run, ...change } }))
      expect(readRun(open, mine, plans), JSON.stringify(change)).toBeNull()
    }
  })

  it('never breaks training when the phone blocks storage or holds something else', () => {
    expect(() => keepRun(blocked, mine, plans, { ...choice, run: run(10) })).not.toThrow()
    expect(() => dropRun(blocked)).not.toThrow()
    expect(readRun(blocked, mine, plans)).toBeNull()
    for (const text of ['not json', 'null', '[]', '{}', '{"run":null}']) {
      const { open, rows } = memory()
      keepRun(open, mine, plans, { ...choice, run: run(10) })
      rows.set([...rows.keys()][0], text)
      expect(readRun(open, mine, plans), text).toBeNull()
    }
  })
})
