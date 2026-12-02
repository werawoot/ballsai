import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { accountSearch, accountSearchError, displayName } from '@/lib/admin-accounts'

// /admin/users (owner, 2 Dec 2026): find an account by its full email or the start of a name, see
// emails partly hidden, see the role; the organizer role is given only through the person's own
// request (sql/89), so the page links there and offers revoke, never a role switch.
// admin_find_accounts (sql/113-115) masks and audits; the route checks the query the same way first
// and takes it by POST, so a typed email never sits in a URL (review, 2 Dec 2026).

const boundary = vi.hoisted(() => ({ user: { id: 'admin-1' } as { id: string } | null, rpc: vi.fn(), approved: [] as unknown[] }))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
  checkUserRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
}))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: boundary.user } }) },
    rpc: boundary.rpc,
    from: () => { const chain: Record<string, unknown> = {}; chain.select = () => chain; chain.eq = () => chain; chain.in = () => chain; chain.order = async () => ({ data: boundary.approved, error: null }); return chain },
  }),
}))
vi.mock('@/lib/monitoring', () => ({ logServerError: () => {} }))

import { POST } from '@/app/api/admin/accounts/route'

const post = (body: unknown) => POST(new Request('http://localhost/api/admin/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
const row = (id: string, role = 'user') => ({ id, full_name: 'Somchai', display_name: null, email_masked: 's***@gmail.com', role, created_at: '2026-12-01T00:00:00Z', has_athlete_profile: false, is_public: false, organizer_request: null, deletion_requested_at: null, birth_date_set: false, is_minor: false, guardian_consent_recorded: false })

beforeEach(() => {
  boundary.user = { id: 'admin-1' }
  boundary.approved = []
  boundary.rpc.mockReset().mockResolvedValue({ data: [], error: null })
})

describe('what counts as a search', () => {
  it('takes one full email, or a name start of 3 to 60 characters', () => {
    expect(accountSearch(' Name@Gmail.com ')).toEqual({ kind: 'email', query: 'Name@Gmail.com' })
    expect(accountSearch('สมชาย')).toEqual({ kind: 'name', query: 'สมชาย' })
    expect(accountSearch('som')).toEqual({ kind: 'name', query: 'som' })
  })
  it('refuses a half email, two letters, or a very long name', () => {
    for (const typed of ['name@', '@gmail.com', 'a b@x.co', 'so', 'ก'.repeat(61)]) expect(accountSearch(typed)).toEqual({ kind: 'invalid' })
    expect(accountSearch('')).toEqual({ kind: 'none' })
    expect(accountSearch(undefined)).toEqual({ kind: 'none' })
  })
})

describe('POST /api/admin/accounts', () => {
  it('searches through admin_find_accounts, one page plus one to know of a next page', async () => {
    boundary.rpc.mockResolvedValue({ data: Array.from({ length: 26 }, (_, i) => row(`00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`)), error: null })
    const response = await post({ query: 'som' })
    expect(response.status).toBe(200)
    expect(boundary.rpc).toHaveBeenCalledWith('admin_find_accounts', { p_query: 'som', p_after: null, p_limit: 26 })
    const body = await response.json()
    expect(body.rows).toHaveLength(25)
    expect(body.hasNext).toBe(true)
  })

  it('refuses a query the database would refuse, before calling it', async () => {
    const response = await post({ query: 'so' })
    expect(response.status).toBe(400)
    expect((await response.json()).problem).toBe('searchInvalid')
    expect(boundary.rpc).not.toHaveBeenCalled()
  })

  it('gives each organizer the organization they were approved for', async () => {
    boundary.rpc.mockResolvedValue({ data: [row('00000000-0000-4000-8000-000000000001', 'organizer')], error: null })
    boundary.approved = [{ user_id: '00000000-0000-4000-8000-000000000001', org_name: 'Club A', province: 'Bangkok' }]
    expect((await (await post({ query: 'som' })).json()).orgs).toEqual({ '00000000-0000-4000-8000-000000000001': { orgName: 'Club A', province: 'Bangkok' } })
  })

  it('asks a signed-out person to sign in, and words the database refusals', async () => {
    boundary.user = null
    expect((await post({ query: 'som' })).status).toBe(401)
    boundary.user = { id: 'admin-1' }
    boundary.rpc.mockResolvedValue({ data: null, error: { message: 'ADMIN_REQUIRED' } })
    const response = await post({ query: 'som' })
    expect(response.status).toBe(403)
    expect((await response.json()).problem).toBe('adminRequired')
  })
})

describe('the database answers', () => {
  it('words the refusals and a missing function', () => {
    expect(accountSearchError({ message: 'SEARCH_INVALID' })).toBe('searchInvalid')
    expect(accountSearchError({ message: 'ADMIN_REQUIRED' })).toBe('adminRequired')
    expect(accountSearchError({ code: 'PGRST202', message: 'Could not find the function' })).toBe('notReady')
    expect(accountSearchError({ message: 'other' })).toBe('failed')
  })
  it('names a row by its account name, then its athlete name', () => {
    expect(displayName({ full_name: 'A', display_name: 'B' })).toBe('A')
    expect(displayName({ full_name: '', display_name: 'B' })).toBe('B')
    expect(displayName({ full_name: null, display_name: null })).toBe('')
  })
})

describe('the page', () => {
  const search = readFileSync('app/admin/users/AccountSearch.tsx', 'utf8')
  it('sends the query by POST and keeps it out of the URL', () => {
    expect(search).toContain("fetch('/api/admin/accounts', { method: 'POST'")
    expect(search).not.toContain('name="q"')
  })
  it('gives no way to set a role, only the organizer queue and revoke', () => {
    expect(search + readFileSync('app/api/admin/accounts/route.ts', 'utf8')).not.toMatch(/role:\s*'(admin|organizer)'|\.update\(/)
    expect(search).toContain('/admin/organizers')
  })
  it('is in the admin menu', () => {
    expect(readFileSync('app/admin/_components/AdminNavigation.tsx', 'utf8')).toContain("href: '/admin/users'")
  })
  it.each(['title', 'searchLabel', 'searchInvalid', 'empty', 'notReady', 'revokeHint', 'minorNoConsent', 'previous'])('%s has Thai and English text', key => {
    expect((th.adminUsers as unknown as Record<string, string>)[key]).toBeTruthy()
    expect((en.adminUsers as unknown as Record<string, string>)[key]).toBeTruthy()
  })
})
