import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { todaySummary, weekLine } from '@/lib/training/today-page'
import { trainingToday } from '@/lib/training/today'
import { TRAINING_PROGRAMS } from '@/lib/training/content'
import { appModeLanding } from '@/lib/app-mode'
import { activeNavItem, navItemsFor } from '@/lib/site-nav'
import { isPrivatePath } from '@/lib/seo'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// /today (owner, 4 Dec 2026: "ทำหน้า 'วันนี้' ต่อเลยครับ"): the training app's first screen. Every
// number is the athlete's own check-ins (SQL63) against the programmes they chose; nothing is
// counted per minute or per drill, so the page never claims more than that.

const solo = TRAINING_PROGRAMS.find(program => program.access === 'solo')!
// 2026-12-04 is a Friday (weekday 4 counted from Monday).
const TODAY = '2026-12-04'
const training = (weekdays: number[], checkins: string[] = []) => ({
  available: true,
  enrollments: [{ id: 'e1', program_id: solo.id, weekdays, start_date: '2026-11-30', status: 'active' as const }],
  checkins: { e1: checkins },
})

describe('the week in one ring', () => {
  it('says what is left, and celebrates only a full week', () => {
    expect(weekLine({ done: 0, planned: 2 })).toEqual({ key: 'ringStart', left: 2 })
    expect(weekLine({ done: 0, planned: 2 }, true)).toEqual({ key: 'ringLeft', left: 2 })
    expect(weekLine({ done: 1, planned: 2 })).toEqual({ key: 'ringLeft', left: 1 })
    expect(weekLine({ done: 2, planned: 2 })).toEqual({ key: 'ringFull', left: 0 })
  })
})

describe('what today holds', () => {
  it('says training is unavailable rather than asking for a programme it cannot read', () => {
    expect(todaySummary(null).state).toBe('unavailable')
  })

  it('asks for a programme when there is none', () => {
    expect(todaySummary(trainingToday({ available: true, enrollments: [], checkins: {} }, TODAY)).state).toBe('noProgramme')
  })

  it('lists today\'s sessions', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4]), TODAY))
    expect(summary.state).toBe('train')
    expect(summary.sessions).toEqual([{ programId: solo.id, enrollmentId: 'e1', program: solo, done: false }])
  })

  it('says when today is done', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4], [TODAY]), TODAY))
    expect(summary.state).toBe('allDone')
  })

  it('is a rest day when no programme trains today, and names the next session', () => {
    const summary = todaySummary(trainingToday(training([0, 2]), TODAY))
    expect(summary.state).toBe('rest')
    expect(summary.next?.programId).toBe(solo.id)
  })

  it('adds up the week from check-ins only', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4], ['2026-11-30']), TODAY))
    expect(summary.week).toEqual({ done: 1, planned: 3, minutes: solo.minutes })
  })

  it('takes a session done on an unplanned day as today\'s training, not as a rest day', () => {
    expect(todaySummary(trainingToday(training([0, 2], [TODAY]), TODAY)).state).toBe('allDone')
  })

  it('offers to make up a missed session, only on a free day and only when one was missed', () => {
    expect(todaySummary(trainingToday(training([0, 2], ['2026-11-30']), TODAY)).makeUp?.programId).toBe(solo.id)
    expect(todaySummary(trainingToday(training([0, 2], ['2026-11-30', '2026-12-02']), TODAY)).makeUp).toBeNull()
    expect(todaySummary(trainingToday(training([5, 6]), TODAY)).makeUp).toBeNull()
    expect(todaySummary(trainingToday(training([0, 4]), TODAY)).makeUp).toBeNull()
  })
})

// Owner, 25 Dec 2026: once the eight weeks were over every day read "rest day", for the person who did
// every session and for the one who came back late.
describe('when a programme is over', () => {
  const later = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10)
  const weeksOn = later(solo.weeks * 7 + 7)
  const other = TRAINING_PROGRAMS.find(program => program.access === 'solo' && program.id !== solo.id)!
  const both = { available: true, checkins: { e1: ['2026-11-30'], e2: [] }, enrollments: [
    { id: 'e2', program_id: other.id, weekdays: [0, 1], start_date: weeksOn, status: 'active' as const },
    { id: 'e1', program_id: solo.id, weekdays: [0, 2], start_date: '2026-11-30', status: 'active' as const },
  ] }

  it('says so instead of one more rest day, with what was really done', () => {
    const summary = todaySummary(trainingToday(training([0, 2], ['2026-11-30', '2026-12-02']), weeksOn))
    expect(summary.state).toBe('ended')
    expect(summary.ended).toEqual([{ enrollmentId: 'e1', program: solo, end: 'over', done: 2, total: solo.weeks * 2 }])
    expect(summary).toMatchObject({ sessions: [], week: null, next: null, makeUp: null })
  })

  it('celebrates on the day of the last session, not from the day after', () => {
    const every = Array.from({ length: solo.weeks }, (_, week) => ['2026-11-30', '2026-12-02'].map(day => new Date(Date.parse(`${day}T00:00:00Z`) + week * 7 * 864e5).toISOString().slice(0, 10))).flat()
    const summary = todaySummary(trainingToday(training([0, 2], every), every.at(-1)!))
    expect(summary.state).toBe('ended')
    expect(summary.ended[0]).toMatchObject({ end: 'completed', done: every.length, total: every.length })
  })

  it('leaves the day to a programme that still runs, and mentions the other beside it', () => {
    const summary = todaySummary(trainingToday(both, weeksOn))
    expect(summary.state).not.toBe('ended')
    expect(summary.ended.map(item => item.enrollmentId)).toEqual(['e1'])
  })

  it('does not ask for a session of a completed programme on the day it was planned, beside one that runs', () => {
    // Both of the last week's sessions done by Tuesday; Wednesday was the planned day.
    const start = '2026-11-30'
    const wednesday = later(solo.weeks * 7 - 7 - 2)
    const every = Array.from({ length: solo.weeks }, (_, week) => [0, week === solo.weeks - 1 ? 1 : 2].map(day => new Date(Date.parse(`${start}T00:00:00Z`) + (week * 7 + day) * 864e5).toISOString().slice(0, 10))).flat()
    const summary = todaySummary(trainingToday({ available: true, checkins: { e1: every, e2: [] }, enrollments: [
      { id: 'e2', program_id: other.id, weekdays: [3, 4], start_date: wednesday, status: 'active' },
      { id: 'e1', program_id: solo.id, weekdays: [0, 2], start_date: start, status: 'active' },
    ] }, wednesday))
    expect(summary).toMatchObject({ state: 'rest', sessions: [] })
    expect(summary.next?.programId).toBe(other.id)
    expect(summary.ended).toMatchObject([{ enrollmentId: 'e1', end: 'completed' }])
  })

  it('has nothing to say while a programme runs', () => {
    expect(todaySummary(trainingToday(training([0, 2, 4]), TODAY)).ended).toEqual([])
  })
})

describe('where it sits', () => {
  it('is the training app\'s first screen', () => {
    expect(appModeLanding('training')).toBe('/today')
    const items = navItemsFor('athlete', 'training')
    expect(items[0]).toMatchObject({ id: 'training', href: '/today' })
    expect(activeNavItem('/today', items)).toBe('training')
    expect(activeNavItem('/training/u14-game-skills-01', items)).toBe('training')
  })

  it('is private: never crawled', () => {
    expect(isPrivatePath('/today')).toBe(true)
  })

  it('sends a signed-out visitor to sign in and back', () => {
    expect(readFileSync('app/today/page.tsx', 'utf8')).toMatch(/redirect\('\/login\?next=\/today'\)/)
  })

  it('has its words in Thai and English', () => {
    for (const key of ['metaTitle', 'ringTitle', 'ringStart', 'ringLeft', 'ringFull', 'ringNote', 'planLine', 'start', 'shortCta', 'rest', 'restBody', 'next', 'preview', 'makeUp', 'allDone', 'trained', 'toProgress', 'noProgramme', 'noProgrammeBody', 'pickProgramme', 'tryFirst', 'more', 'allTraining']) {
      expect(th.todayPage, key).toHaveProperty(key)
      expect(en.todayPage, key).toHaveProperty(key)
    }
  })
})

it('credits a completed session independently of the measured time', () => {
  const timed = { ...training([4], [TODAY]), seconds: { e1: { [TODAY]: 406 } } }
  expect(todaySummary(trainingToday(timed, TODAY)).week).toMatchObject({
    done: 1, planned: 1, minutes: 7,
  })
})
