import { createElement, type ComponentType, type ReactElement } from 'react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SELF_START_AGE } from '@/lib/training/age-gate'
import { teamGateStep } from '@/lib/team-join'
import th from '@/messages/th.json'

const rpc = vi.hoisted(() => vi.fn())
const state = vi.hoisted(() => ({ profile: null as null | { display_name: string }, born: null as string | null, links: [] as { status: string }[], failed: false }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), notFound: () => { throw new Error('notFound') }, usePathname: () => '/join/x' }))
vi.mock('@/lib/rate-limit', () => {
  const limit = async () => ({ allowed: true })
  return { checkRateLimit: limit, checkAddressRateLimit: limit, checkUserRateLimit: limit }
})
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    rpc, auth: { getUser: async () => ({ data: { user: { id: 'u', email: 'child@example.com' } } }) },
    from: (table: string) => {
      const answer = table === 'guardian_links' ? { data: state.links, error: state.failed ? { code: 'x' } : null } : { data: state.profile, error: null }
      const query: Record<string, unknown> = { then: (done: (value: unknown) => void) => done(answer) }
      for (const step of ['select', 'eq', 'in', 'maybeSingle']) query[step] = () => query
      return query
    },
  }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) => key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)[part], (th as Record<string, unknown>)[namespace]),
}))

import { POST } from '@/app/api/team-join/route'
import { PATCH } from '@/app/api/team-members/[memberId]/route'
import JoinTeamPage from '@/app/join/[token]/page'

const TOKEN = '0123456789abcdef0123456789abcdef'
const M = '33333333-3333-4333-8333-333333333333'
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
const yearsAgo = (years: number) => `${new Date().getFullYear() - years}-01-01`

beforeEach(() => {
  Object.assign(state, { profile: { display_name: 'ต้น' }, born: null, links: [], failed: false })
  rpc.mockReset()
  rpc.mockImplementation(async (name: string) => name === 'my_athlete_private'
    ? { data: state.profile ? [{ birth_date: state.born, guardian_consent_at: null }] : [], error: null }
    : { data: [{ team_name: 'T', coach_name: null, province: null, open: true }], error: null })
})

describe('the join page asks one thing at a time (ADR-017 decision 24)', () => {
  const render = async () => text(renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never,
    await JoinTeamPage({ params: Promise.resolve({ token: TOKEN }), searchParams: Promise.resolve({ ask: '1' }) }) as ReactElement)))

  it('no birth date: asks it, and the name only when there is none', async () => {
    const page = await render()
    expect(page).toContain(th.teamGate.birthLabel)
    expect(page).not.toContain(th.joinPage.nameLabel)
    state.profile = { display_name: ' ' }
    expect(await render()).toContain(th.joinPage.nameLabel)
  })
  it('under 11: the three steps, and no request button', async () => {
    state.born = yearsAgo(8)
    const page = await render()
    expect(page).toContain(th.teamGate.guardianTitle)
    expect(page).not.toContain(th.joinPage.askHint)
    expect(page).toContain('child@example.com')
    state.links = [{ status: 'pending' }]
    expect(await render()).toContain(th.teamGate.accept)
  })
  it('11 and over, or under 11 with a guardian: the request button as before', async () => {
    for (const [born, links] of [[yearsAgo(11), []], [yearsAgo(30), []], [yearsAgo(8), [{ status: 'accepted' }]]] as const) {
      Object.assign(state, { born, links })
      const page = await render()
      expect(page).toContain(th.joinPage.askHint)
      expect(page).not.toContain(th.teamGate.birthLabel)
      expect(page).not.toContain(th.teamGate.guardianTitle)
    }
  })
  it('no athlete profile, or a failed read: the button, and the database answers', async () => {
    state.profile = null
    expect(await render()).not.toContain(th.teamGate.birthLabel)
    Object.assign(state, { profile: { display_name: 'ต้น' }, failed: true })
    expect(await render()).not.toContain(th.teamGate.guardianTitle)
  })
})

describe('the refusals of SQL134', () => {
  const cases = [['TEAM_BIRTH_DATE_REQUIRED', 'teamBirthDateRequired', 'birthDate'], ['TEAM_GUARDIAN_REQUIRED', 'teamGuardianRequired', 'guardian'], ['TEAM_ATHLETE_NOT_READY', 'teamAthleteNotReady', null]] as const
  it('reach the page as codes, from asking, accepting and answering an invitation', async () => {
    for (const [message, code, step] of cases) {
      rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message } })
      const asked = await POST(new Request('http://localhost/api/team-join', { method: 'POST', body: JSON.stringify({ action: 'request', data: { token: TOKEN } }) }))
      const answered = await PATCH(new Request('http://localhost/api/team-members/x', { method: 'PATCH', body: JSON.stringify({ status: 'accepted' }) }), { params: Promise.resolve({ memberId: M }) })
      for (const response of [asked, answered]) expect([response.status, (await response.json()).code]).toEqual([409, code])
      expect(teamGateStep(code)).toBe(step)
    }
    expect(teamGateStep('joinTeamFull')).toBeNull()
  })
  it('tell the coach neither the age nor what is missing', () => {
    expect(th.apiErrors.teamAthleteNotReady).not.toMatch(/อายุ|11|วันเกิด|ผู้ปกครอง/)
  })
})

describe('SQL134', () => {
  const read = (name: string) => readFileSync(`sql/134-team-age-gate-${name}.sql`, 'utf8')
  const code = read('v1').replace(/^\s*--.*$/gm, '')
  it('stands on both tables, with the age of the page', () => {
    expect(code).toMatch(/before insert on public\.team_join_requests\s+for each row/)
    expect(code).toMatch(/before insert or update of status, athlete_id, team_id on public\.team_members\s+for each row/)
    expect(code).toContain(`interval '${SELF_START_AGE} years'`)
    expect(code).toMatch(/g\.status = 'accepted' and g\.consent_at is not null/)
  })
  it('cannot be called, changes no data, and is undone by its rollback', () => {
    expect(code).toMatch(/security definer\s+set search_path = ''/)
    expect(code).toMatch(/revoke all on function public\.team_age_gate\(\) from public, anon, authenticated;/)
    expect(code).not.toMatch(/\b(update public|delete from|drop table|alter table|insert into)\b/i)
    for (const name of ['team_join_requests_age_gate', 'team_members_age_gate']) expect(read('down')).toContain(`drop trigger if exists ${name}`)
    expect(read('down')).toContain('drop function if exists public.team_age_gate()')
  })
  it('has checks that only read, survive a paste, and know this function', () => {
    for (const name of ['precheck', 'postcheck']) {
      expect(read(name)).not.toMatch(/[\\*]/)
      expect(read(name).replace(/^\s*--.*$/gm, '')).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i)
    }
    const body = read('v1').split('as $$').pop()!.split('$$;')[0]
    expect(read('postcheck')).toContain(`fingerprint ${createHash('md5').update(body).digest('hex').slice(0, 8)}.`)
  })
})
