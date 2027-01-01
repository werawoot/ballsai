import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, user: 'org-1' as string | null }))
// No row-level security here on purpose: what the page does not filter for itself comes back.
function fakeClient() {
  const from = (table: string) => {
    let rows: Row[] = db.tables[table] ?? []
    let head = false
    const orders: [string, boolean][] = []
    let slice: [number, number] | null = null
    const builder = {
      select: (_columns: string, options?: { head?: boolean }) => { head = Boolean(options?.head); return builder },
      eq: (column: string, value: unknown) => { rows = rows.filter(row => row[column] === value); return builder },
      in: (column: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[column])); return builder },
      order: (column: string, options?: { ascending?: boolean }) => { orders.push([column, options?.ascending !== false]); return builder },
      range: (start: number, end: number) => { slice = [start, end]; return builder },
      single: async () => ({ data: rows[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => {
        const sorted = [...rows].sort((a, b) => orders.reduce((sum, [column, up]) => sum || String(a[column]).localeCompare(String(b[column])) * (up ? 1 : -1), 0))
        return Promise.resolve(head ? { count: rows.length, error: null } : { data: slice ? sorted.slice(slice[0], slice[1] + 1) : sorted, error: null }).then(resolve)
      },
    }
    return builder
  }
  return { from, auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) } }
}
vi.mock('@/lib/supabase-server', () => ({ createServerSupabaseClient: async () => fakeClient() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
  useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/dashboard',
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'th',
  getTranslations: async (namespace: string) => createTranslator({ locale: 'th', messages: th, namespace: namespace as never }),
}))
vi.mock('@/components/PageHeader', () => ({ default: () => null }))

import Page from '@/app/dashboard/tournaments/[id]/teams/page'

const render = async (page?: string) => {
  const element = await Page({ params: Promise.resolve({ id: 'cup' }), searchParams: Promise.resolve({ page }) })
  const Provider = NextIntlClientProvider as unknown as ComponentType<Record<string, unknown>>
  return renderToStaticMarkup(createElement(Provider, { locale: 'th', messages: th }, element as ReactElement))
}
const cup = (more: Row = {}) => ({ id: 'cup', name: 'บอลเยาวชน', organizer_id: 'org-1', status: 'open', start_date: '2099-01-02', end_date: null, fee: 0, max_teams: 8, ...more })
const team = (n: number, more: Row = {}) => ({ id: `t${n}`, name: `ทีมที่ ${n}`, tournament_id: 'cup', status: 'confirmed', created_by: null, created_at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`, ...more })
const text = th.addedTeams

beforeEach(() => {
  db.user = 'org-1'
  db.tables = { profiles: [{ id: 'org-1', role: 'organizer' }, { id: 'org-2', role: 'organizer' }, { id: 'admin-1', role: 'admin' }], tournaments: [cup()], teams: [] }
})

describe('/dashboard/tournaments/[id]/teams (ADR-018 part 2)', () => {
  it('opens only for the organizer of the tournament and an admin', async () => {
    db.tables.teams = [team(1)]
    for (const [user, seen] of [['org-1', true], ['admin-1', true], ['org-2', false]] as const) {
      db.user = user
      const html = await render()
      expect(html.includes('ทีมที่ 1')).toBe(seen)
      expect(html.includes(text.notFound)).toBe(!seen)
    }
    db.user = null
    await expect(render()).rejects.toThrow('redirect /login?next=/dashboard/tournaments/cup/teams')
  })

  it('sends the owner of a tournament who is not an organizer, or not any more, to where that is explained', async () => {
    db.tables.profiles = [{ id: 'org-1', role: 'player' }]
    await expect(render()).rejects.toThrow('redirect /organizer-request')
    db.tables.profiles = []
    expect(await render()).toContain(text.notFound)
  })

  it('asks for a team name only, and still points to inviting the coach', async () => {
    const html = await render()
    expect(html).toContain(text.hint)
    expect(html.match(/<input/g)).toHaveLength(1)
    expect(html).toContain(text.empty)
    expect(html).toContain(text.inviteText)
    expect(html).toMatch(/href="https:\/\/line\.me\//)
    expect(html).not.toContain(text.results)
  })

  it('marks who entered each team, and offers to change only the teams added here', async () => {
    db.tables.teams = [team(1), team(2, { created_by: 'coach-1' }), team(3, { created_by: 'coach-2', status: 'pending' }), team(4, { created_by: 'coach-3', status: 'rejected' }), team(5, { created_by: 'coach-4', status: 'draft' })]
    const html = await render()
    expect(html).toContain('ทีมทั้งหมด 3 จาก 8 ทีม')
    for (const badge of [text.addedBadge, text.coachBadge, text.pendingBadge]) expect(html.split(`>${badge}<`)).toHaveLength(2)
    expect(html.match(/aria-label="แก้ชื่อ: /g)).toHaveLength(1)
    expect(html).toContain('aria-label="แก้ชื่อ: ทีมที่ 1"')
    expect(html).not.toContain('ทีมที่ 4')
    expect(html).not.toContain('ทีมที่ 5')
    expect(html).toContain('/dashboard/results?tournament=cup')
  })

  it('when every place is taken: no field, no invitation, and the way to raise the number', async () => {
    db.tables.tournaments = [cup({ max_teams: 2 })]
    db.tables.teams = [team(1), team(2, { status: 'pending', created_by: 'coach-1' })]
    const html = await render()
    expect(html).not.toContain('<input')
    expect(html).toContain('/dashboard/tournaments/cup/edit')
    expect(html).not.toContain(text.inviteText)
  })

  it('a team can still be added after registration closed; only the invitation goes', async () => {
    db.tables.tournaments = [cup({ status: 'closed', max_teams: null, fee: 500 })]
    const html = await render()
    expect(html).toContain('<input')
    expect(html).toContain(text.feeNote)
    expect(html).not.toContain(text.inviteText)
  })

  it('is read a page at a time, newest first, and the count is of all of them', async () => {
    db.tables.tournaments = [cup({ max_teams: 64 })]
    db.tables.teams = Array.from({ length: 42 }, (_, index) => team(index + 1))
    const first = await render()
    expect(first).toContain('ทีมทั้งหมด 42 จาก 64 ทีม')
    expect(first.match(/class="od-team"/g)).toHaveLength(30)
    expect(first).toContain('>ทีมที่ 42<')
    expect(first).not.toContain('>ทีมที่ 12<')
    expect(first).toContain('/dashboard/tournaments/cup/teams?page=2')
    const second = await render('2')
    expect(second.match(/class="od-team"/g)).toHaveLength(12)
    expect(second).toContain('>ทีมที่ 1<')
    // A page emptied by taking teams out does not say that there are none.
    const third = await render('3')
    expect(third).not.toContain(text.empty)
    expect(third).toContain('/dashboard/tournaments/cup/teams?page=2')
  })
})
