import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { askedDays } from '@/lib/training/plan'
import { addDays, changeDays, plannedDays, planOf, sessionDates, trainingProgress, weekdayOf } from '@/lib/training/schedule'

// Other weekdays for a running programme (T76, owner 27 Dec 2026; ADR-017 decision 22).
const row = (start_date: string, weekdays: number[], more = {}) => ({ id: 'e', program_id: 'p', status: 'active', start_date, weekdays, days_from: null, kept_dates: [], ...more })
const change = (entry: ReturnType<typeof row>, weekdays: number[], checkins: string[], today: string) => {
  const { from, kept } = changeDays({ ...planOf(entry), weeks: 8, checkins, today })
  return { ...entry, weekdays, days_from: from, kept_dates: kept } as ReturnType<typeof row> & { days_from: string; kept_dates: string[] }
}
const progress = (entry: ReturnType<typeof row>, checkins: string[], today: string) => trainingProgress({ ...planOf(entry), weeks: 8, checkins, today })

describe('changing the weekdays of a running programme', () => {
  it('chosen wrong on the first day: the new days count at once, and nothing is missed', () => {
    // Monday 4 January, Monday and Tuesday chosen; on Wednesday it becomes Thursday and Saturday.
    const now = change(row('2027-01-04', [0, 1]), [3, 5], [], '2027-01-06')
    expect(plannedDays(now, 8).slice(0, 3)).toEqual(['2027-01-07', '2027-01-09', '2027-01-14'])
    expect(progress(now, [], '2027-01-06')).toMatchObject({ done: 0, total: 16, week: 1, next: '2027-01-07' })
  })

  it('in the middle: what is trained is kept, the week never asks for more, and the past is as it was', () => {
    const checkins = ['2027-01-04', '2027-01-06', '2027-01-11'], before = row('2027-01-04', [0, 2])
    const now = change(before, [1, 4], checkins, '2027-01-12') // a Tuesday, one session done this week
    expect(plannedDays(now, 8).slice(0, 5)).toEqual(['2027-01-04', '2027-01-06', '2027-01-11', '2027-01-12', '2027-01-19'])
    expect(progress(now, checkins, '2027-01-12')).toMatchObject({ done: 3, total: 16, today: '2027-01-12' })
  })

  it('on a day already trained the new days begin tomorrow, and before the first day on that day', () => {
    expect(changeDays({ start: '2027-01-04', weekdays: [0, 2], weeks: 8, checkins: ['2027-01-04'], today: '2027-01-04' })).toEqual({ from: '2027-01-05', kept: ['2027-01-04'] })
    expect(changeDays({ start: '2027-01-05', weekdays: [0, 2], weeks: 8, checkins: [], today: '2027-01-04' })).toEqual({ from: '2027-01-05', kept: [] })
  })

  it('an enrolment never changed, or read before sql/130, plans as it always did', () => {
    const old = { start_date: '2027-01-06', weekdays: [0, 2] }
    expect(plannedDays(old, 8)).toEqual(sessionDates('2027-01-06', [0, 2], 8))
    expect(plannedDays(row('2027-01-06', [0, 2]), 8)).toEqual(sessionDates('2027-01-06', [0, 2], 8))
  })

  it('whatever is changed, and however often: no session is lost, none is added, and no missed day appears', () => {
    let seed = 7
    const r = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }
    for (let i = 0; i < 400; i++) {
      const size = 1 + r(3), pick = () => { const days: number[] = []; while (days.length < size) { const day = r(7); if (!days.includes(day)) days.push(day) } return days.sort() }
      const start = addDays('2027-01-04', r(7))
      let entry = row(start, pick()), today = start
      const checkins: string[] = []
      for (let changes = 0; changes < 3; changes++) {
        const asked = plannedDays(entry, 8)
        for (const end = addDays(today, r(14)); today < end; today = addDays(today, 1)) if (r(3) === 0 || (asked.includes(today) && r(4) > 0)) checkins.push(today)
        const before = progress(entry, checkins, today), missed = askedDays(entry, 8, checkins).filter(day => day < today && !checkins.includes(day))
        entry = change(entry, pick(), checkins, today)
        const after = progress(entry, checkins, today), dates = plannedDays(entry, 8), label = JSON.stringify({ entry, checkins, today })
        expect(after.total, label).toBe(8 * size)
        expect(after.done, label).toBeGreaterThanOrEqual(before.done)
        expect(new Set(dates).size, label).toBe(dates.length)
        const now = askedDays(entry, 8, checkins).filter(day => day < today && !checkins.includes(day))
        expect(now.filter(day => !missed.includes(day)), label).toEqual([])
        const weeks = new Map<string, number>()
        for (const day of dates) { const monday = addDays(day, -weekdayOf(day)); weeks.set(monday, (weeks.get(monday) ?? 0) + 1) }
        expect(Math.max(...weeks.values()), label).toBeLessThanOrEqual(size)
      }
    }
  })
})

describe('SQL130', () => {
  const read = (name: string) => readFileSync(`sql/${name}`, 'utf8')
  const home = (sql: string) => sql.match(/create or replace function public\.my_profile_home[\s\S]*?\n\$\$;/)?.[0]
  it('is SQL107\'s my_profile_home but for the two columns, and the rollback puts that one back', () => {
    const old = home(read('107-my-profile-home-weight-v1.sql'))
    expect(home(read('130-training-days-change-v1.sql'))).toBe(old!.replace('e.start_date, e.status\n', 'e.start_date, e.status, e.days_from, e.kept_dates\n'))
    expect(home(read('130-training-days-change-down.sql'))).toBe(old)
  })
  it('lets the athlete write the two columns and nothing new besides', () => {
    expect(read('130-training-days-change-v1.sql').match(/^grant .*$/gm)).toEqual(['grant update (days_from, kept_dates) on public.training_enrollments to authenticated;', 'grant execute on function public.my_profile_home(text, text) to authenticated;'])
  })
})
