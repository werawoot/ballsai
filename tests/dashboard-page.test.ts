import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { withFallback } from '@/i18n/config'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// The database is the boundary: tables answered in order, with eq filters (also on the
// embedded tournament), head counts and ranges, as PostgREST would.
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }))
function fakeClient() {
  const from = (table: string) => {
    let rows = db.tables[table] ?? []
    let head = false
    let slice: [number, number] | null = null
    const get = (row: Record<string, unknown>, path: string) => path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], row)
    const builder = {
      select: (_columns: string, options?: { head?: boolean }) => { head = Boolean(options?.head); return builder },
      eq: (column: string, value: unknown) => { rows = rows.filter(row => get(row, column) === value); return builder },
      in: (column: string, values: unknown[]) => { rows = rows.filter(row => values.includes(get(row, column))); return builder },
      neq: (column: string, value: unknown) => { rows = rows.filter(row => get(row, column) !== value); return builder },
      limit: (count: number) => { slice = [0, count - 1]; return builder },
      order: () => builder,
      range: (start: number, end: number) => { slice = [start, end]; return builder },
      single: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(head
        ? { data: null, count: rows.length, error: null }
        : { data: slice ? rows.slice(slice[0], slice[1] + 1) : rows, count: null, error: null }).then(resolve),
    }
    return builder
  }
  return { from, auth: { getUser: async () => ({ data: { user: { id: 'org-1' } } }) } }
}
vi.mock('@supabase/ssr', () => ({ createServerClient: () => fakeClient() }))
vi.mock('next/headers', () => ({ cookies: () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
}))
const messages = withFallback(en, th)
const dashboardLabels = (messages.labels as typeof th.labels).dashboardLabels
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async (namespace?: string) => createTranslator({ locale: 'en', messages, namespace } as never),
}))

import DashboardPage from '@/app/dashboard/page'

const tournaments = Array.from({ length: 25 }, (_, index) => ({ id: `t${index + 1}`, name: `Cup ${index + 1}`, organizer_id: 'org-1', location: 'Pitch', start_date: '2026-11-01', fee: 500, status: 'open' }))
const pending = Array.from({ length: 15 }, (_, index) => ({ id: `team${index + 1}`, name: `Team ${index + 1}`, status: 'pending', members: '', tournament_id: 't1', tournaments: { name: 'Cup 1', organizer_id: 'org-1' } }))
const render = async (searchParams: Record<string, string>) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'en', messages, timeZone: 'Asia/Bangkok' } as never,
    await (DashboardPage as (props: never) => Promise<ReactElement>)({ searchParams } as never)))
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, '&'))

describe('/dashboard pages its tournaments and its approval queue separately', () => {
  it('keeps the other list\'s page in every page link', async () => {
    db.tables = { profiles: [{ id: 'org-1', role: 'organizer' }], tournaments, teams: pending, payments: [] }
    const html = await render({ page: '2', pending: '2' })
    expect(html).toContain('Cup 11')
    expect(html).not.toContain('Cup 21<')
    expect(hrefs(html)).toEqual(expect.arrayContaining([
      '/dashboard?pending=2&page=1', '/dashboard?pending=2&page=3',
      '/dashboard?page=2&pending=1',
    ]))
    expect(hrefs(html)).not.toContain('/dashboard?page=2&pending=3')
  })

  it('shows the totals from counts, not from the rows on this page', async () => {
    db.tables = { profiles: [{ id: 'org-1', role: 'organizer' }], tournaments, teams: pending, payments: [] }
    const html = await render({})
    expect(html).toContain('>25<')
    expect(html).toContain('(15)')
  })

  it('still offers the way back from a queue page emptied by approvals', async () => {
    db.tables = { profiles: [{ id: 'org-1', role: 'organizer' }], tournaments, teams: pending.slice(0, 5), payments: [] }
    const html = await render({ pending: '2' })
    expect(hrefs(html)).toContain('/dashboard?pending=1')
  })
})

describe('/dashboard approval cards: one button per pending team', () => {
  const team = (id: string, fee: number | null) => ({ id, name: `Team ${id}`, status: 'pending', members: '', tournament_id: 't1', tournaments: { name: 'Cup 1', organizer_id: 'org-1', fee } })
  const paying = (teamId: string, status = 'pending') => ({ id: `pay-${teamId}`, team_id: teamId, amount: 500, status, slip_url: 'slips/x.jpg' })
  const base = { profiles: [{ id: 'org-1', role: 'organizer' }], tournaments }

  it('confirms the team and its payment with one button when a slip is waiting', async () => {
    db.tables = { ...base, teams: [team('a', 500)], payments: [paying('a')] }
    const html = await render({})
    expect(html).toContain('Confirm team and payment')
    expect(html).not.toContain('>Confirm<')
    expect(html).toContain('Reject')
  })

  it('offers only the team confirmation where there is no fee and no payment', async () => {
    db.tables = { ...base, teams: [team('b', 0)], payments: [] }
    const html = await render({})
    expect(html).toContain('>Confirm<')
    expect(html).not.toContain('Confirm team and payment')
  })

  it('offers only the team confirmation once the payment is confirmed', async () => {
    db.tables = { ...base, teams: [team('c', 500)], payments: [paying('c', 'confirmed')] }
    const html = await render({})
    expect(html).toContain('>Confirm<')
    expect(html).not.toContain('Confirm team and payment')
  })

  it('says a free tournament needs no slip instead of "no slip uploaded yet"', async () => {
    db.tables = { ...base, teams: [team('e', 0)], payments: [] }
    const html = await render({})
    expect(html).toContain(dashboardLabels.freeNoSlip)
    expect(html).not.toContain('ยังไม่ได้อัปโหลดสลิป')
  })

  it('tells the organizer where submitted teams will appear while none is waiting', async () => {
    db.tables = { ...base, teams: [], payments: [] }
    const html = await render({})
    expect(html).toContain(dashboardLabels.noPendingTitle)
    expect(html).toContain(dashboardLabels.noPendingText)
  })

  it('waits for the slip of a paid tournament: no confirm button, a way to reject', async () => {
    db.tables = { ...base, teams: [team('d', 500)], payments: [] }
    const html = await render({})
    expect(html).not.toContain('>Confirm<')
    expect(html).not.toContain('Confirm team and payment')
    expect(html).toContain('Reject')
  })
})

describe('/dashboard order: what waits for the organizer first (owner, 1 Jan 2027)', () => {
  const organizer = { profiles: [{ id: 'org-1', role: 'organizer' }], payments: [] }
  it('puts the teams to confirm above the tournaments, and a quiet line about them below', async () => {
    db.tables = { ...organizer, tournaments, teams: pending }
    const waiting = await render({})
    expect(waiting.indexOf('Team 1<')).toBeLessThan(waiting.indexOf('id="my-tournaments"'))
    db.tables = { ...organizer, tournaments, teams: [] }
    const none = await render({})
    expect(none.indexOf(dashboardLabels.noPendingTitle)).toBeGreaterThan(none.indexOf('id="my-tournaments"'))
  })
  it('asks a new organizer one thing, with no row of zeros and no coach tool', async () => {
    db.tables = { ...organizer, tournaments: [], teams: [] }
    const html = await render({})
    expect(html).not.toContain('gp-figure')
    expect(html).not.toContain(dashboardLabels.noPendingTitle)
    expect(html.match(/ui-btn-primary/g)).toHaveLength(1)
    expect(hrefs(html)).not.toContain('/match-plan')
  })
})

describe('/dashboard for an account that is not an organizer yet', () => {
  it('explains instead of sending them back to the home page, and offers the request first (ADR-013)', async () => {
    db.tables = { profiles: [{ id: 'org-1', role: 'user' }], tournaments: [], teams: [], payments: [] }
    const html = await render({})
    expect(html).toContain('This account is not an organizer yet')
    expect(html).toContain('You can ask to become an organizer yourself')
    expect(hrefs(html)).toEqual(expect.arrayContaining(['/organizer-request', '/tournaments']))
    expect(hrefs(html).indexOf('/organizer-request')).toBeLessThan(hrefs(html).indexOf('/tournaments'))
    expect(html).not.toMatch(/line\.me|mailto:|tel:/)
  })

  it('still shows the dashboard to an organizer and to an admin', async () => {
    for (const role of ['organizer', 'admin']) {
      db.tables = { profiles: [{ id: 'org-1', role }], tournaments, teams: [], payments: [] }
      const html = await render({})
      expect(html).not.toContain('This account is not an organizer yet')
      expect(html).toContain('Cup 1')
    }
  })
})

describe('/dashboard tournament cards (owner, 31 Dec 2026: round one)', () => {
  const cup = (over: Record<string, unknown>) => ({ ...tournaments[0], id: 'cup-1', name: 'Isan Cup', start_date: '2099-03-14', end_date: null, ...over })
  const card = async (over: Record<string, unknown>, teams: Record<string, unknown>[] = []) => {
    db.tables = { profiles: [{ id: 'org-1', role: 'organizer' }], tournaments: [cup(over)], teams, payments: [] }
    return render({})
  }
  const line = (html: string) => hrefs(html).find(href => href.startsWith('https://line.me/'))

  it('sends an open tournament to LINE with its name and public page', async () => {
    const html = await card({})
    const text = decodeURIComponent(line(html)!.split('text=')[1])
    expect(text).toContain('Isan Cup')
    expect(text).toMatch(/\/tournaments\/cup-1\?openExternalBrowser=1$/)
    expect(hrefs(html)).toContain('/tournaments/cup-1')
  })
  it('does not invite teams to one that is a draft, closed or over', async () => {
    for (const over of [{ status: 'draft' }, { status: 'closed' }, { start_date: '2020-03-14' }]) expect(line(await card(over))).toBeUndefined()
  })
  const entered = (id: string, status: string) => ({ id, name: id, status, members: '', tournament_id: 'cup-1', tournaments: { name: 'Isan Cup', organizer_id: 'org-1', fee: 0 } })
  it('stops inviting when every place is taken, as submitting would be refused (sql/99)', async () => {
    expect(line(await card({ max_teams: 2 }, [entered('a', 'confirmed'), entered('b', 'draft')]))).toBeDefined()
    expect(line(await card({ max_teams: 2 }, [entered('a', 'confirmed'), entered('b', 'pending')]))).toBeUndefined()
  })
  // One main button: what this tournament waits for (owner, 1 Jan 2027).
  const main = (html: string) => [...html.matchAll(/<a[^>]*class="ui-btn ui-btn-primary"[^>]*href="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, '&'))
  const two = [entered('a', 'confirmed'), entered('b', 'confirmed')]
  it('asks for teams until two are confirmed: one has nobody to play', async () => {
    for (const teams of [[], two.slice(0, 1)]) {
      const html = await card({}, teams)
      expect(main(html)).toEqual(['/dashboard/tournaments/cup-1/teams'])
      expect(hrefs(html).some(href => href.startsWith('/dashboard/results') || href.endsWith('/fixtures'))).toBe(false)
    }
  })
  it('asks for nothing on the card while the teams above wait for an answer, or once it is over without two teams', async () => {
    const waiting = await card({}, [entered('a', 'confirmed'), entered('b', 'pending')])
    const own = (html: string) => html.slice(html.indexOf('id="my-tournaments"'))
    expect(main(own(waiting))).toEqual([])
    expect(hrefs(own(waiting))).toContain('/dashboard/tournaments/cup-1/teams')
    expect(main(own(await card({ start_date: '2020-03-14', end_date: '2020-03-15' }, [])))).toEqual([])
    expect(main(own(await card({ start_date: '2020-03-14', end_date: null }, [])))).toEqual([])
  })
  it('keeps the match plan one tap away', async () => {
    expect(hrefs(await card({}, two))).toContain('/match-plan')
  })
  it('then for the schedule, with the results one tap away', async () => {
    const html = await card({}, two)
    expect(main(html)).toEqual(['/dashboard/tournaments/cup-1/fixtures'])
    expect(hrefs(html)).toEqual(expect.arrayContaining(['/dashboard/results?tournament=cup-1', '/dashboard/tournaments/cup-1/teams']))
  })
  it('then for the results, once the schedule is out or the day has come', async () => {
    for (const over of [{ fixtures_published_at: '2099-01-01T00:00:00Z' }, { start_date: '2020-03-14', end_date: '2099-03-14' }]) {
      const html = await card(over, two)
      expect(main(html)).toEqual(['/dashboard/results?tournament=cup-1'])
      expect(hrefs(html)).toContain('/dashboard/tournaments/cup-1/fixtures')
    }
  })
  it('asks a draft to be opened first', async () => {
    const html = await card({ status: 'draft' }, two)
    expect(main(html)).toEqual([])
    expect(html).toMatch(/<button[^>]*class="ui-btn ui-btn-primary"[^>]*>.*?เปิดรับสมัคร/)
  })
  it('writes the day as people read it, and a free entry as free', async () => {
    const html = await card({ fee: 0 })
    expect(html).toMatch(/14 Mar 2099/)
    expect(html).not.toContain('2099-03-14')
    expect(html).not.toContain('฿0')
  })
})
