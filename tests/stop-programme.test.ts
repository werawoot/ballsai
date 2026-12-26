import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { historyStreak } from '@/lib/athlete-home'
import { calendar } from '@/lib/training/plan'
import { newRoundStart } from '@/lib/training/programme-end'
import { progressView } from '@/lib/training/progress'
import { trainingToday } from '@/lib/training/today'
import en from '@/messages/en.json'
import th from '@/messages/th.json'

// Stopping a programme (owner, 26 Dec 2026; T75): "ประวัติการซ้อมยังอยู่". Until now the days in a row left a
// stopped programme out altogether, so whoever changed programme would have gone back to 0.
const MON = '2026-10-26', TUE = '2026-10-27', WED = '2026-10-28', THU = '2026-10-29', FRI = '2026-10-30'
const everyDay = [0, 1, 2, 3, 4, 5, 6]
const enrolment = (id: string, from: string, more: object = {}) => ({ id, program_id: 'u10-foundation-01', weekdays: everyDay, start_date: from, status: 'active', ...more })
const stopped = (at: string) => enrolment('e1', MON, { status: 'stopped', updated_at: at })
const trained = (id: string, ...days: string[]) => days.map(session_date => ({ enrollment_id: id, session_date }))
const streak = (enrollments: ReturnType<typeof enrolment>[], checkins: ReturnType<typeof trained>, today: string) => historyStreak({ available: true, enrollments, checkins }, today)

describe('days in a row after a programme is stopped', () => {
  it('keeps the days trained before the stop, on the day and after it', () => {
    const plan = [stopped('2026-10-28T12:00:00Z')]
    for (const today of [WED, THU, '2026-11-20']) expect(streak(plan, trained('e1', MON, TUE, WED), today), today).toBe(3)
  })

  it('asks nothing of the day it was stopped, and adds nothing for it either', () => {
    expect(streak([stopped('2026-10-28T01:00:00Z')], trained('e1', MON, TUE), THU)).toBe(2)
  })

  it('goes on in the programme chosen instead', () => {
    const plan = [enrolment('e2', THU, { program_id: 'u10-ball-mastery-01' }), stopped('2026-10-28T12:00:00Z')]
    expect(streak(plan, [...trained('e1', MON, TUE, WED), ...trained('e2', THU, FRI)], FRI)).toBe(5)
  })

  it('still ends at a day missed before the stop: stopping wipes no miss away', () => {
    expect(streak([stopped('2026-10-28T12:00:00Z')], trained('e1', MON), WED)).toBe(0)
    expect(streak([stopped('2026-10-28T12:00:00Z')], trained('e1', MON, WED), WED)).toBe(1)
  })

  it('takes the day of the stop in Thailand, not in UTC', () => {
    // 18:30 UTC on Wednesday is 01:30 on Thursday in Bangkok, so Wednesday was still asked for.
    expect(streak([stopped('2026-10-28T18:30:00Z')], trained('e1', MON, TUE), THU)).toBe(0)
  })

  it('forgets a programme chosen by mistake and never trained, so every page says the same number', () => {
    const right = enrolment('e2', MON, { program_id: 'u10-ball-mastery-01', weekdays: [0, 2] })
    const kept = trained('e2', MON, WED)
    // /profile reads only the running programmes while nothing was recorded in another one.
    expect(streak([right], kept, WED)).toBe(2)
    expect(streak([right, stopped('2026-10-28T12:00:00Z')], kept, WED)).toBe(2)
    // Never trained in its whole eight weeks, up to Tuesday, and then replaced: the same.
    expect(streak([right, enrolment('e1', '2026-09-02', { status: 'finished' })], kept, WED)).toBe(2)
  })

  it('leaves every session and its minutes in the totals', () => {
    const view = progressView({ enrollments: [stopped('2026-10-28T12:00:00Z')], checkins: trained('e1', MON, TUE, WED).map(row => ({ ...row, seconds_trained: 600 })), today: THU })
    expect([view.sessions, view.minutes, view.programmes.length]).toEqual([3, 30, 0])
  })

  it('is counted the same way for a guardian', () => {
    const page = readFileSync(new URL('../app/guardian/[athleteId]/progress/page.tsx', import.meta.url), 'utf8')
    expect(page).toContain('historyStreak(history, today)')
    expect(page).not.toContain('dayStreak')
  })
})

describe('the 30 days on /progress after a change of programme', () => {
  const state = (days: ReturnType<typeof calendar>, date: string) => days.find(item => item.date === date)?.state

  it('still show the days trained in the one that was left, and what was missed in it', () => {
    const plan = [enrolment('e2', FRI, { program_id: 'u10-ball-mastery-01', weekdays: [4, 6] }), stopped('2026-10-28T12:00:00Z')]
    const days = calendar(FRI, plan, trained('e1', MON, WED))
    expect([MON, TUE, WED, THU, FRI].map(date => state(days, date))).toEqual(['done', 'missed', 'done', 'off', 'planned'])
    expect(days.filter(item => item.state === 'done')).toHaveLength(2)
  })

  it('stay the thirty days of a programme that runs, whatever was trained before its first day in it', () => {
    // Trained today, a Thursday, in a programme of Mondays and Wednesdays: what is planned still shows.
    const days = calendar(THU, [enrolment('e2', THU, { weekdays: [0, 2] })], trained('e2', THU))
    expect(days.filter(item => item.state === 'planned').length).toBeGreaterThan(0)
    // A short programme beside a longer one, left weeks ago: the longer one's thirty days hold its days already.
    const beside = calendar(FRI, [enrolment('e2', MON), enrolment('e3', TUE, { status: 'stopped', updated_at: '2026-10-29T12:00:00Z' })], trained('e3', TUE))
    expect(beside[0].date).toBe(MON)
  })

  it('show nothing of a programme chosen by mistake and never trained', () => {
    const plan = [enrolment('e2', MON, { program_id: 'u10-ball-mastery-01', weekdays: [0, 2] }), stopped('2026-10-29T12:00:00Z')]
    expect([MON, TUE, WED].map(date => state(calendar(THU, plan, trained('e2', MON, WED)), date))).toEqual(['done', 'rest', 'done'])
  })
})

describe('the first day of the programme chosen instead', () => {
  const beside = trainingToday({ available: true, enrollments: [enrolment('e2', MON)], checkins: { e2: [WED] } }, WED)

  it('is tomorrow for someone who already trained today in the one they left', () => {
    expect(newRoundStart(beside, WED, ['e2', 'e1'])).toBe(THU)
  })

  it('is today when today\'s training was in one that still runs', () => {
    expect(newRoundStart(beside, WED, ['e2'])).toBe(WED)
    expect(newRoundStart(beside, WED, [])).toBe(WED)
  })
})

describe('what the person is told', () => {
  it('says before stopping what stays and what starts again', () => {
    expect(th.training.stop.body).toContain('ยังอยู่')
    expect(th.training.stop.body).toContain('นับ')
  })

  it('names the buttons it points to by the words on them', () => {
    for (const { training } of [th, en]) {
      expect(training.stop.halfDone).toContain(`"${training.goToday}"`)
      expect(training.stop.refused).toContain(`"${training.stop.confirm}"`)
    }
  })
})
