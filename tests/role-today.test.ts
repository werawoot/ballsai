import { describe, expect, it } from 'vitest'
import { childDay, coachFocus, coachAction, dayPart, guardianDay, waitingAnswers, type CoachEvent } from '@/lib/role-today'
import { fetchCoachDay, fetchGuardianDay } from '@/lib/role-today-data'
import { fetchMyTraining } from '@/lib/training/data'
import { activeNavItem, navItemsFor } from '@/lib/site-nav'
import { todaySummary } from '@/lib/training/today-page'
import { trainingToday } from '@/lib/training/today'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// Owner, 1 Jan 2027, from the approved pictures: /today opens on the guardian's child, or on the coach's
// team, with the one thing that waits for them as the main button.

// Wednesday 6 January 2027, 12:00 in Thailand.
const NOW = Date.parse('2027-01-06T05:00:00Z'), TODAY = '2027-01-06'
const event = (id: string, starts_at: string, more: Partial<CoachEvent> = {}): CoachEvent => ({ id, team_id: 't1', kind: 'training', title: 'ซ้อมทีม', starts_at, location: null, reminded_at: null, ...more })

describe("the coach's day", () => {
  it("is about today's next session, then the one that started last, then the next one of another day", () => {
    const started = event('a', '2027-01-06T02:00:00Z'), tonight = event('b', '2027-01-06T10:00:00Z'), later = event('c', '2027-01-06T12:00:00Z'), saturday = event('d', '2027-01-09T01:00:00Z')
    expect(coachFocus([saturday, later, tonight, started], NOW)).toMatchObject({ focus: { id: 'b' }, today: true, started: false, others: [{ id: 'a' }, { id: 'c' }] })
    expect(coachFocus([saturday, started], NOW)).toMatchObject({ focus: { id: 'a' }, today: true, started: true, others: [] })
    expect(coachFocus([saturday], NOW)).toMatchObject({ focus: { id: 'd' }, today: false, started: false })
    expect(coachFocus([event('old', '2027-01-04T10:00:00Z')], NOW)).toMatchObject({ focus: null })
  })

  it('counts a day as it is in Thailand, not in UTC', () => {
    // 00:30 on Thursday in Thailand is still Wednesday in UTC.
    expect(coachFocus([event('a', '2027-01-06T17:30:00Z')], NOW)).toMatchObject({ focus: { id: 'a' }, today: false })
  })

  const ask = (more: Partial<Parameters<typeof coachAction>[0]> = {}) => coachAction({ event: event('a', '2027-01-06T10:00:00Z'), today: true, started: false, members: 18, asking: 0, waiting: 4, marked: false, own: true, club: true, now: NOW, ...more })
  it('offers one thing to do about it', () => {
    expect(ask()).toBe('remind')
    expect(ask({ waiting: 0 })).toBe('open')
    expect(ask({ waiting: 0, event: event('a', '2027-01-06T10:00:00Z', { kind: 'match' }) })).toBe('plan')
    expect(ask({ started: true })).toBe('attendance')
    expect(ask({ started: true, marked: true })).toBe('open')
    expect(ask({ members: 0, waiting: 0 })).toBe('invite')
    // Somebody is at the door already; a tournament's entry has no link to send.
    expect(ask({ members: 0, waiting: 0, asking: 2 })).toBe('accept')
    expect(ask({ members: 0, waiting: 0, club: false })).toBe('open')
    // Another day's session is not chased yet.
    expect(ask({ today: false })).toBe('open')
    expect(ask({ today: false, event: event('a', '2027-01-09T01:00:00Z', { kind: 'match' }) })).toBe('plan')
  })
  it('does not offer a reminder the database would refuse (sql/71: once in six hours)', () => {
    expect(ask({ event: event('a', '2027-01-06T10:00:00Z', { reminded_at: '2027-01-06T01:00:00Z' }) })).toBe('open')
    expect(ask({ event: event('a', '2027-01-06T10:00:00Z', { reminded_at: '2027-01-05T22:00:00Z' }) })).toBe('remind')
  })
  it("leaves an assistant what is theirs: no invitation and no match plan of the head coach's team", () => {
    expect(ask({ own: false, club: false, members: 0, waiting: 0 })).toBe('open')
    expect(ask({ own: false, club: false, waiting: 0, event: event('a', '2027-01-06T10:00:00Z', { kind: 'match' }) })).toBe('open')
  })

  it('names the part of the day', () => {
    expect(dayPart('2027-01-06T01:00:00Z')).toBe('morning') // 08:00
    expect(dayPart('2027-01-06T06:00:00Z')).toBe('afternoon') // 13:00
    expect(dayPart('2027-01-06T10:00:00Z')).toBe('evening') // 17:00
  })
})

describe("the guardian's day", () => {
  const summaryOf = (weekdays: number[], days: string[] = []) => {
    const view = trainingToday({ available: true, enrollments: [{ id: 'e1', program_id: 'u10-ball-mastery-01', weekdays, start_date: '2027-01-04', status: 'active' }], checkins: { e1: days } }, TODAY)
    return { summary: todaySummary(view), week: view.week }
  }
  const child = (id: string, training = summaryOf([0, 2, 4])) => ({ id, name: id, ...training })
  const answer = (id: string, kid: string, starts_at: string, said: 'yes' | 'no' | null = null) => ({ event_id: id, team_name: 'U13', kind: 'training' as const, title: 'ซ้อมทีม', starts_at, location: null, athlete_id: kid, athlete_name: kid, answer: said })

  it('says what today is for the child', () => {
    expect(childDay(child('a', summaryOf([0, 2, 4], [TODAY])), [], TODAY)).toBe('trained')
    expect(childDay(child('a'), [], TODAY)).toBe('planned')
    expect(childDay(child('a', summaryOf([0, 4])), [], TODAY)).toBe('rest')
    // A team session today is not a day of rest, unless the child cannot come.
    expect(childDay(child('a', summaryOf([0, 4])), [answer('x', 'a', '2027-01-06T10:00:00Z')], TODAY)).toBe('team')
    expect(childDay(child('a', summaryOf([0, 4])), [answer('x', 'a', '2027-01-06T10:00:00Z', 'no')], TODAY)).toBe('rest')
    expect(childDay(child('a', summaryOf([0, 4])), [answer('x', 'b', '2027-01-06T10:00:00Z')], TODAY)).toBe('rest')
    // It started, so it is no longer among the ones to come.
    expect(childDay(child('a', summaryOf([0, 4])), [], TODAY, ['a'])).toBe('team')
    // A programme whose weeks are over is not one more day of rest.
    expect(childDay({ ...child('a'), summary: { ...summaryOf([0, 4]).summary, state: 'ended' } }, [], TODAY)).toBe('ended')
    expect(childDay({ id: 'a', name: 'a', summary: todaySummary(null), week: [] }, [], TODAY)).toBe('unavailable')
    expect(childDay({ id: 'a', name: 'a', summary: todaySummary(trainingToday({ available: true, enrollments: [], checkins: {} }, TODAY)), week: [] }, [], TODAY)).toBe('noProgramme')
  })

  it("asks about the soonest session without an answer, of the guardian's own children only", () => {
    const events = [answer('late', 'a', '2027-01-09T01:00:00Z'), answer('soon', 'a', '2027-01-06T10:00:00Z'), answer('said', 'a', '2027-01-06T09:00:00Z', 'yes'), answer('mine', 'me', '2027-01-06T08:00:00Z')]
    expect(waitingAnswers(events, ['a']).map(row => row.event_id)).toEqual(['soon', 'late'])
  })

  it('puts what comes next in order: own training first on a day, then sessions already answered, a no too', () => {
    const day = guardianDay({ children: [child('a')], linked: ['a'], events: [answer('sat', 'a', '2027-01-09T01:00:00Z', 'yes'), answer('no', 'a', '2027-01-07T01:00:00Z', 'no'), answer('ask', 'a', '2027-01-08T01:00:00Z')], today: TODAY })
    expect(day.asks.map(row => row.event_id)).toEqual(['ask'])
    expect(day.next).toEqual([
      expect.objectContaining({ type: 'team', event: expect.objectContaining({ event_id: 'no' }) }),
      expect.objectContaining({ type: 'training', date: '2027-01-08' }),
      expect.objectContaining({ type: 'team', event: expect.objectContaining({ event_id: 'sat' }) }),
    ])
  })
})

// Answers each read by its table or function: rows, or an error. The filters are the browser flow's to prove.
type Answer = { data?: unknown; error?: { code: string }; count?: number }
function fake(answers: Record<string, Answer | ((select: string, filters: string[]) => Answer)>) {
  const reply = (name: string, select: string, filters: string[]) => { const answer = answers[name] ?? { data: [] }; return { data: null, error: null, count: null, ...(typeof answer === 'function' ? answer(select, filters) : answer) } }
  const from = (table: string) => {
    let select = ''; const filters: string[] = []
    const builder: Record<string, unknown> = { select: (columns: string) => { select = columns; return builder }, then: (resolve: (value: unknown) => unknown) => Promise.resolve(reply(table, select, filters)).then(resolve) }
    for (const name of ['eq', 'in', 'is', 'gt', 'gte', 'lte', 'order', 'limit', 'range']) builder[name] = (...args: unknown[]) => { filters.push([name, ...args].join(' ')); return builder }
    return builder
  }
  return { from, rpc: async (name: string) => reply(name, '', []) } as never
}

describe('what is read for the day', () => {
  const club = { id: 't1', name: 'U13', kind: 'club' }
  const started = { ...event('a', '2027-01-05T10:00:00Z'), team_event_attendance: [] }
  const past = (rows: unknown[]) => (select: string) => ({ data: select.includes('attendance') ? rows : [] })
  it('says that it failed, never that the day is empty', async () => {
    const broken = { error: { code: '57014' } }
    for (const table of ['teams', 'my_staff_teams', 'team_events', 'team_join_requests_for', 'team_members']) {
      expect(await fetchCoachDay(fake({ teams: { data: [club] }, team_events: past([started]), [table]: broken }), 'me', NOW), table).toEqual({ state: 'failed' })
    }
    expect(await fetchGuardianDay(fake({ guardian_links: broken }), 'me', NOW, 'ลูก')).toEqual({ state: 'failed' })
    const link = { athlete_id: 'a', status: 'accepted', athlete_profiles: { display_name: 'a' } }
    expect(await fetchGuardianDay(fake({ guardian_links: { data: [link] }, my_team_hub: broken }), 'me', NOW, 'ลูก')).toMatchObject({ state: 'day', teamFailed: true })
    // A programme that could not be read is not "no programme".
    expect(await fetchMyTraining(fake({ training_enrollments: broken }), 'a')).toMatchObject({ available: false })
  })
  it('asks for attendance only where somebody could come, in a team they assist too, and says when there may be more', async () => {
    const staff = { data: [{ staff_id: 's', team_id: 't2', team_name: 'U15', status: 'accepted' }] }
    const day = (rows: unknown[], members: unknown[]) => fetchCoachDay(fake({ my_staff_teams: staff, team_events: past(rows), team_members: { data: members } }), 'me', NOW)
    const theirs = { ...started, team_id: 't2' }
    expect(await day([theirs], [])).toMatchObject({ unmarked: [] })
    expect(await day([theirs], [{ team_id: 't2' }])).toMatchObject({ unmarked: [{ id: 'a' }], unmarkedMore: false })
    // Ten sessions are read: one of them marked, and there may still be an eleventh.
    const ten = Array.from({ length: 10 }, (_, index) => ({ ...theirs, id: `e${index}`, team_event_attendance: index ? [] : [{ event_id: 'e0' }] }))
    expect(await day(ten, [{ team_id: 't2' }])).toMatchObject({ unmarked: { length: 9 }, unmarkedMore: true })
  })
  it("asks about a child's session even when there are more children than the page shows", async () => {
    const links = Array.from({ length: 8 }, (_, index) => ({ athlete_id: `k${index}`, status: 'accepted', athlete_profiles: { display_name: `k${index}` } }))
    const day = await fetchGuardianDay(fake({ guardian_links: { data: links }, my_team_hub: { data: { events: [{ event_id: 'x', team_name: 'U13', kind: 'training', title: 'ซ้อมทีม', starts_at: '2027-01-06T10:00:00Z', location: null, athlete_id: 'k7', athlete_name: 'k7', answer: null }] } } }), 'me', NOW, 'ลูก')
    expect(day).toMatchObject({ more: 2, asks: [{ event_id: 'x' }], children: { length: 6 } })
  })
})

describe('the way there', () => {
  it('is the first tab of a guardian and a coach, and nothing else loses its tab', () => {
    for (const kind of ['guardian', 'coach'] as const) {
      const items = navItemsFor(kind)
      expect(items[0]).toMatchObject({ id: 'today', href: '/today' })
      expect(activeNavItem('/today', items)).toBe('today')
    }
    expect(activeNavItem('/team-members/t1', navItemsFor('coach'))).toBe('team')
    // Five tabs is the most a bar holds: the coach reaches tournaments from "mine".
    expect(activeNavItem('/tournaments/t1', navItemsFor('coach'))).toBe('profile')
    expect(activeNavItem('/tournaments/t1', navItemsFor('guardian'))).toBe('tournaments')
    expect(th.nav.items.today).toBe('วันนี้')
    expect(en.nav.items.today).toBe('Today')
  })
  it('has the same words in both languages', () => {
    const keys = (value: object): string[] => Object.entries(value).flatMap(([key, item]) => typeof item === 'object' ? keys(item).map(rest => `${key}.${rest}`) : [key])
    expect(keys(en.roleToday)).toEqual(keys(th.roleToday))
    expect(JSON.stringify(th.roleToday)).not.toMatch(/นักเตะ|ผู้เล่น/)
  })
})
