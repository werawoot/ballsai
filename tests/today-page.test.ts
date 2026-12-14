import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bangkokHour, dayPart, todaySummary } from '@/lib/training/today-page'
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

describe('the time of day', () => {
  it('is the Bangkok hour, whatever the server clock', () => {
    expect(bangkokHour(new Date('2026-12-04T00:30:00Z'))).toBe(7)
    expect(bangkokHour(new Date('2026-12-04T17:30:00Z'))).toBe(0)
  })

  it('greets by morning, afternoon and evening', () => {
    expect(dayPart(5)).toBe('morning')
    expect(dayPart(11)).toBe('morning')
    expect(dayPart(12)).toBe('afternoon')
    expect(dayPart(16)).toBe('afternoon')
    expect(dayPart(17)).toBe('evening')
    expect(dayPart(2)).toBe('evening')
  })
})

describe('what today holds', () => {
  it('says training is unavailable rather than asking for a programme it cannot read', () => {
    expect(todaySummary(null, 0).state).toBe('unavailable')
  })

  it('asks for a programme when there is none', () => {
    expect(todaySummary(trainingToday({ available: true, enrollments: [], checkins: {} }, TODAY), 0).state).toBe('noProgramme')
  })

  it('lists today\'s sessions with their planned minutes and drills', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4]), TODAY), 0)
    expect(summary.state).toBe('train')
    expect(summary.sessions).toEqual([{ programId: solo.id, program: solo, minutes: solo.minutes, drills: solo.drills.length, week: 1, weeks: solo.weeks, done: false }])
    expect(summary.minutesLeft).toBe(solo.minutes)
    expect(summary.planned).toBe(1)
    expect(summary.done).toBe(0)
  })

  it('says when today is done, and leaves no minutes to go', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4], [TODAY]), TODAY), 1)
    expect(summary.state).toBe('allDone')
    expect(summary.minutesLeft).toBe(0)
    expect(summary.streak).toBe(1)
  })

  it('is a rest day when no programme trains today, and names the next session', () => {
    const summary = todaySummary(trainingToday(training([0, 2]), TODAY), 0)
    expect(summary.state).toBe('rest')
    expect(summary.next?.programId).toBe(solo.id)
  })

  it('adds up the week from check-ins only', () => {
    const summary = todaySummary(trainingToday(training([0, 2, 4], ['2026-11-30']), TODAY), 0)
    expect(summary.week).toEqual({ done: 1, planned: 3, minutes: solo.minutes, plannedMinutes: 3 * solo.minutes, percent: 33 })
    expect(summary.days.map(day => [day.done, day.planned])).toEqual([[1, 1], [0, 0], [0, 1], [0, 0], [0, 1], [0, 0], [0, 0]])
  })

  it('counts a day as done only when every programme planned that day is', () => {
    const other = TRAINING_PROGRAMS.find(program => program.access === 'solo' && program.id !== solo.id)!
    const two = {
      available: true,
      enrollments: [
        { id: 'e1', program_id: solo.id, weekdays: [4], start_date: '2026-11-30', status: 'active' },
        { id: 'e2', program_id: other.id, weekdays: [4], start_date: '2026-11-30', status: 'active' },
      ],
      checkins: { e1: [TODAY] },
    }
    const friday = todaySummary(trainingToday(two, TODAY), 0).days[4]
    expect([friday.done, friday.planned]).toEqual([1, 2])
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
    for (const key of ['metaTitle', 'greeting', 'streak', 'sessionsToday', 'minutesLeft', 'start', 'done', 'rest', 'restBody', 'next', 'allDone', 'weekTitle', 'weekLine', 'noProgramme', 'noProgrammeBody', 'pickProgramme', 'tryFirst', 'selfNote', 'days', 'dayDone', 'dayPlanned', 'dayRest', 'today', 'drills', 'minutes', 'allTraining']) {
      expect(th.todayPage, key).toHaveProperty(key)
      expect(en.todayPage, key).toHaveProperty(key)
    }
  })
})

it('credits a completed session independently of the measured time', () => {
  const timed = { ...training([4], [TODAY]), seconds: { e1: { [TODAY]: 406 } } }
  expect(todaySummary(trainingToday(timed, TODAY), 0).week).toMatchObject({
    done: 1, planned: 1, minutes: 7, percent: 100,
  })
})
