import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// What a guardian's request does, and what its end does, is decided in the database (sql/136). The app asks no more
// often than a person would, and says a refusal in plain words.

const state = vi.hoisted(() => ({ user: null as { id: string } | null, address: true, account: true, rpcError: null as { message: string } | null, calls: [] as unknown[][], status: 'pending' as string | null, readFails: false, asked: [] as unknown[][], tags: 0 }))
vi.mock('next/cache', () => ({ revalidateTag: () => { state.tags += 1 } }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (...call: unknown[]) => { state.calls.push(call); return { data: state.rpcError ? null : 'link-1', error: state.rpcError } },
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (...pair: unknown[]) => { state.asked.push([table, ...pair]); return query },
        maybeSingle: async () => state.readFails ? { data: null, error: { message: 'timeout' } } : { data: state.status && { status: state.status }, error: null },
      }
      return query
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: state.address, retryAfterSeconds: 30 }),
  checkUserRateLimit: async () => ({ allowed: state.account, retryAfterSeconds: 60 }),
}))

import { POST } from '@/app/api/guardian-links/route'
import { DELETE } from '@/app/api/guardian-links/[linkId]/route'

const ask = () => POST(new Request('http://localhost/api/guardian-links', { method: 'POST', body: JSON.stringify({ athleteEmail: ' child@example.com ', consent: true }) }))

beforeEach(() => { Object.assign(state, { user: { id: 'me' }, address: true, account: true, rpcError: null, calls: [], status: 'pending', readFails: false, asked: [], tags: 0 }) })

describe('a guardian asks to be linked', () => {
  it('the request goes to the database as it was typed, without the spaces', async () => {
    const response = await ask()
    expect(await response.json()).toEqual({ ok: true, linkId: 'link-1' })
    expect(state.calls).toEqual([['request_guardian_link', { p_athlete_email: 'child@example.com', p_confirm_consent: true }]])
  })

  it('already linked: says so, and that nothing more is needed', async () => {
    state.rpcError = { message: 'GUARDIAN_ALREADY_LINKED' }
    const response = await ask()
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: th.apiErrors.guardianAlreadyLinked, code: 'guardianAlreadyLinked' })
    expect(en.apiErrors.guardianAlreadyLinked).toBeTruthy()
  })

  it('so many times and no more, for an account and for an address', async () => {
    for (const limit of ['address', 'account'] as const) {
      state[limit] = false
      const response = await ask()
      expect(response.status).toBe(429)
      expect((await response.json()).code).toBe('tooManyRequests')
      state[limit] = true
    }
    expect(state.calls).toEqual([])
  })
})

const end = (query = '') => DELETE(new Request(`http://localhost/api/guardian-links/link-1${query}`, { method: 'DELETE' }), { params: Promise.resolve({ linkId: 'link-1' }) })

describe('a guardian takes back a request', () => {
  it('that still waits: it ends, and the public pages keep their copies', async () => {
    expect((await end('?waiting=1')).status).toBe(200)
    expect(state.asked).toEqual([['guardian_links', 'id', 'link-1'], ['guardian_links', 'guardian_id', 'me']])
    expect(state.calls).toEqual([['revoke_guardian_link', { p_link_id: 'link-1' }]])
    expect(state.tags).toBe(0)
  })

  it('that the child accepted meanwhile: nothing ends, and it says so', async () => {
    state.status = 'accepted'
    const response = await end('?waiting=1')
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: th.apiErrors.guardianRequestAccepted, code: 'guardianRequestAccepted' })
    expect(en.apiErrors.guardianRequestAccepted).toBeTruthy()
    expect(state.calls).toEqual([])
  })

  it('when its state cannot be read: nothing ends', async () => {
    state.readFails = true
    expect((await end('?waiting=1')).status).toBe(400)
    state.readFails = false
    state.status = null
    expect((await end('?waiting=1')).status).toBe(400)
    expect(state.calls).toEqual([])
  })

  it('an accepted link is ended only when that is what was asked', async () => {
    state.status = 'accepted'
    expect((await end()).status).toBe(200)
    expect(state.calls).toHaveLength(1)
    expect(state.tags).toBeGreaterThan(0)
  })
})

describe('sql/136', () => {
  const sql = readFileSync('sql/136-guardian-link-end-v1.sql', 'utf8')
  const body = (name: string) => { const at = sql.indexOf(`function public.${name}(`); return sql.slice(at, sql.indexOf('$$;', at)) }

  it('only an accepted link, and only after the athlete’s row is held, decides about the profile', () => {
    const end = body('revoke_guardian_link')
    const steps = ["if v_link.status <> 'accepted' then return; end if;", 'where a.user_id = v_link.athlete_id for update;', 'if not exists (select 1 from public.guardian_links', 'is_public = false'].map(text => end.indexOf(text))
    expect(steps.every(at => at > 0)).toBe(true)
    expect([...steps].sort((a, b) => a - b)).toEqual(steps)
  })

  it('asking again never undoes an accepted link', () => {
    expect(body('request_guardian_link')).toMatch(/on conflict[\s\S]*where l\.status <> 'accepted'[\s\S]*GUARDIAN_ALREADY_LINKED/)
  })

  it('the browser mock follows the same rule', () => {
    const mock = readFileSync('scripts/e2e/mock-supabase.mjs', 'utf8')
    expect(mock).toContain("refuse('GUARDIAN_ALREADY_LINKED')")
    expect(mock).toMatch(/if \(before !== 'accepted'\) return/)
  })
})
