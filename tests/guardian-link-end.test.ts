import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// What a guardian's request does, and what its end does, is decided in the database (sql/136). The app asks no more
// often than a person would, and says a refusal in plain words.

const state = vi.hoisted(() => ({ user: null as { id: string } | null, address: true, account: true, rpcError: null as { message: string } | null, calls: [] as unknown[][] }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (...call: unknown[]) => { state.calls.push(call); return { data: state.rpcError ? null : 'link-1', error: state.rpcError } },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: state.address, retryAfterSeconds: 30 }),
  checkUserRateLimit: async () => ({ allowed: state.account, retryAfterSeconds: 60 }),
}))

import { POST } from '@/app/api/guardian-links/route'

const ask = () => POST(new Request('http://localhost/api/guardian-links', { method: 'POST', body: JSON.stringify({ athleteEmail: ' child@example.com ', consent: true }) }))

beforeEach(() => { Object.assign(state, { user: { id: 'me' }, address: true, account: true, rpcError: null, calls: [] }) })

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
