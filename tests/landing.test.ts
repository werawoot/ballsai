import { beforeEach, describe, expect, it, vi } from 'vitest'

// Where the app opens after signing in and from the phone's icon (owner, 1 Jan 2027: "เปิดที่หน้า "วันนี้" เลยครับ"):
// a guardian and a coach on their day, a training athlete on today's session, everyone else on ของฉัน.
type Row = { onboarding_persona: string | null; role: string | null; onboarding_completed_at: string | null; app_mode?: string }
const db = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@example.com' } as { id: string; email: string } | null, row: null as unknown, error: null as unknown }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) }, useRouter: () => ({}) }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/public-data', () => ({ getPublicPlatformCounts: async () => null }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.error ? null : db.row, error: db.error }) }) }) }),
  }),
}))
import WelcomePage from '@/app/welcome/page'
import LoginPage from '@/app/login/page'
import { landingFor } from '@/lib/onboarding'
import { LANDING_PATH } from '@/lib/safe-next'

const row = (onboarding_persona: string | null, role = 'player', app_mode = 'compete'): Row => ({ onboarding_persona, role, app_mode, onboarding_completed_at: '2026-12-01T00:00:00Z' })
const went = async (page: Promise<unknown>) => page.then(() => 'stayed', (error: Error) => error.message.replace(/^to /, ''))
const welcome = (query: { next?: string; again?: string } = {}) => went(WelcomePage({ searchParams: Promise.resolve(query) }))
const login = (query: { next?: string } = {}) => went(LoginPage({ searchParams: Promise.resolve(query) }))

beforeEach(() => { db.user = { id: 'u1', email: 'a@example.com' }; db.error = null; db.row = row('guardian') })

describe('the first page of each role', () => {
  it('is today for a guardian, a coach and a training athlete, and ของฉัน for the others', () => {
    const of = (persona: string | null, role = 'player', mode: 'training' | 'compete' | null = 'compete') => landingFor({ persona, role, mode })
    expect([of('guardian'), of('coach_organizer'), of('athlete', 'player', 'training'), of(null, 'player', 'training')]).toEqual(Array(4).fill('/today'))
    expect([of('coach_organizer', 'organizer'), of('coach_organizer', 'admin'), of(null, 'admin'), of('venue_owner'), of('sponsor_brand'), of('athlete'), of('athlete', 'player', null)]).toEqual(Array(7).fill('/profile'))
  })
})

describe('signing in', () => {
  it('opens there when no other page asked for the sign-in', async () => {
    expect(await welcome()).toBe('/today')
    expect(await welcome({ next: LANDING_PATH })).toBe('/today')
    db.row = row('coach_organizer')
    expect(await welcome({ next: LANDING_PATH })).toBe('/today')
    db.row = row('coach_organizer', 'organizer')
    expect(await welcome({ next: LANDING_PATH })).toBe('/profile')
    db.row = row('athlete', 'player', 'training')
    expect(await welcome({ next: LANDING_PATH })).toBe('/today')
  })
  it('still goes back to the page that asked', async () => {
    expect(await welcome({ next: '/tournaments/abc' })).toBe('/tournaments/abc')
    expect(await login({ next: '/guardian' })).toBe('/guardian')
    // "ของฉัน" opened while signed out (a bookmark, a notification's link) is a page that asked, too.
    expect(await welcome({ next: '/profile' })).toBe('/profile')
  })
  it('is the same for someone who opens /login already signed in', async () => {
    expect(await login()).toBe('/welcome')
  })
  it('sends someone signed out to sign in, and asks a new account who they are', async () => {
    db.row = { ...row(null), onboarding_completed_at: null }
    expect(await welcome()).toBe('stayed')
    db.user = null
    expect(await welcome()).toBe('/login?next=%2Fwelcome')
  })
  // The icon opens here every day: a read that fails must not ask somebody their role again, over their answers.
  it('does not ask the role again when it could not be read, unless the person came to change it', async () => {
    db.error = { code: '57014' }
    expect(await welcome()).toBe('/profile')
    expect(await welcome({ next: '/tournaments/abc' })).toBe('/tournaments/abc')
    expect(await welcome({ again: '1' })).toBe('stayed')
  })
})
