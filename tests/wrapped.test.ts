import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { periodRange, parsePeriod, wrappedSummary } from '@/lib/training/wrapped'
import { TRAINING_PROGRAMS } from '@/lib/training/content'
import { activeNavItem, navItemsFor } from '@/lib/site-nav'
import { isPrivatePath } from '@/lib/seo'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// /progress/wrapped (owner, 4 Dec 2026: "ทำสรุปสถิติแบบ wrapped ต่อเลยครับ"): this week or this
// month in a few big numbers. Only the athlete's own records: check-ins (credited at each
// programme's planned length) and the runs they logged.

const [a, b] = TRAINING_PROGRAMS.filter(program => program.access === 'solo')
const TODAY = '2026-12-04' // a Friday
const enrollments = [
  { id: 'e1', program_id: a.id, weekdays: [0, 2, 4], start_date: '2026-11-01', status: 'active' },
  { id: 'e2', program_id: b.id, weekdays: [1, 3], start_date: '2026-11-01', status: 'stopped' },
]

describe('the period', () => {
  it('is this week or this month, nothing else', () => {
    expect(parsePeriod('month')).toBe('month')
    expect(parsePeriod('week')).toBe('week')
    expect(parsePeriod('year')).toBe('month')
    expect(parsePeriod(undefined)).toBe('month')
  })

  it('runs from Monday, or the first of the month, to today', () => {
    expect(periodRange('week', TODAY)).toEqual({ from: '2026-11-30', to: TODAY, days: 5 })
    expect(periodRange('month', TODAY)).toEqual({ from: '2026-12-01', to: TODAY, days: 4 })
  })
})

describe('the summary', () => {
  const checkins = [
    { enrollment_id: 'e1', session_date: '2026-11-28' }, // last month
    { enrollment_id: 'e1', session_date: '2026-11-30' }, // last month, this week
    { enrollment_id: 'e1', session_date: '2026-12-02' },
    { enrollment_id: 'e2', session_date: '2026-12-02' },
    { enrollment_id: 'e1', session_date: '2026-12-04' },
  ]
  const runs = [{ run_date: '2026-12-03', distance_m: 2500, duration_s: 900 }, { run_date: '2026-11-29', distance_m: 9999, duration_s: 1 }]

  it('counts only what falls in the period, at each programme\'s planned length', () => {
    const month = wrappedSummary({ period: 'month', today: TODAY, enrollments, checkins, runs })
    expect(month.sessions).toBe(3)
    expect(month.minutes).toBe(2 * a.minutes + b.minutes)
    expect(month.trainedDays).toEqual(['2026-12-02', '2026-12-04'])
    expect(month.runs).toEqual({ count: 1, distanceM: 2500, durationS: 900 })
    const week = wrappedSummary({ period: 'week', today: TODAY, enrollments, checkins, runs })
    expect(week.sessions).toBe(4)
    expect(week.runs.count).toBe(1)
  })

  it('names the programme trained most', () => {
    const month = wrappedSummary({ period: 'month', today: TODAY, enrollments, checkins, runs })
    expect(month.top).toEqual({ programId: a.id, sessions: 2 })
  })

  it('on a tie, names the programme trained first in the period', () => {
    const tie = [{ enrollment_id: 'e2', session_date: '2026-12-01' }, { enrollment_id: 'e1', session_date: '2026-12-02' }]
    expect(wrappedSummary({ period: 'month', today: TODAY, enrollments, checkins: tie, runs: [] }).top).toEqual({ programId: b.id, sessions: 1 })
  })

  it('says when there is nothing yet', () => {
    const empty = wrappedSummary({ period: 'week', today: TODAY, enrollments, checkins: [], runs: [] })
    expect(empty.sessions).toBe(0)
    expect(empty.minutes).toBe(0)
    expect(empty.top).toBeNull()
    expect(empty.empty).toBe(true)
  })

  it('skips a check-in whose programme is no longer in the catalogue, rather than guessing its length', () => {
    const gone = wrappedSummary({ period: 'month', today: TODAY, enrollments: [{ id: 'x', program_id: 'removed', weekdays: [0], start_date: '2026-11-01', status: 'active' }], checkins: [{ enrollment_id: 'x', session_date: TODAY }], runs: [] })
    expect(gone.sessions).toBe(1)
    expect(gone.minutes).toBe(0)
    expect(gone.unknownLength).toBe(1)
  })
})

describe('where it sits', () => {
  it('belongs to the progress tab and is private', () => {
    expect(activeNavItem('/progress/wrapped', navItemsFor('athlete', 'training'))).toBe('progress')
    expect(isPrivatePath('/progress/wrapped')).toBe(true)
  })

  it('reads every page of the history and of the runs', () => {
    const page = readFileSync('app/progress/wrapped/page.tsx', 'utf8')
    expect(page).toMatch(/fetchTrainingHistory\(/)
    expect(page).toMatch(/fetchRunsBetween\(/)
    expect(page).toMatch(/redirect\('\/login\?next=\/progress\/wrapped'\)/)
    // A failed run read is never a zero: it says so, and does not turn the page into "nothing yet".
    expect(page).toMatch(/summary\.empty && runs !== null/)
    expect(readFileSync('lib/running-data.ts', 'utf8')).toMatch(/export async function fetchRunsBetween[\s\S]*\.range\(/)
  })

  it('is one tap from /progress and from the week on /today', () => {
    expect(readFileSync('app/progress/page.tsx', 'utf8')).toMatch(/href="\/progress\/wrapped"/)
    expect(readFileSync('app/today/page.tsx', 'utf8')).toMatch(/href="\/progress\/wrapped\?period=week"/)
  })

  it('has its words in Thai and English', () => {
    for (const key of ['metaTitle', 'title', 'periods', 'minutesLead', 'minutesUnit', 'hours', 'sessionsLine', 'daysTitle', 'daysLine', 'streakTitle', 'streakUnit', 'topTitle', 'topLine', 'runTitle', 'runLine', 'emptyTitle', 'emptyBody', 'toToday', 'source', 'incomplete', 'notReady', 'unknownLength', 'range']) {
      expect(th.wrappedPage, key).toHaveProperty(key)
      expect(en.wrappedPage, key).toHaveProperty(key)
    }
  })
})
