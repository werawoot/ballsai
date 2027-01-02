import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// Three separate consents (sql/138, owner 1 Jan 2027). Who may give one and what goes when it is taken back is decided in the
// database (sql/checks/138-sandbox-test.mjs); here is what the app sends, and what it says when it is refused.

const state = vi.hoisted(() => ({ user: null as { id: string } | null, account: true, rpcError: null as { code?: string; message: string } | null, calls: [] as unknown[][], tags: 0 }))
vi.mock('next/cache', () => ({ revalidateTag: () => { state.tags += 1 } }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (...call: unknown[]) => { state.calls.push(call); return { data: state.rpcError ? null : 'link-1', error: state.rpcError } },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
  checkUserRateLimit: async () => ({ allowed: state.account, retryAfterSeconds: 60 }),
}))

import { POST as ask } from '@/app/api/guardian-links/route'
import { POST as set } from '@/app/api/consents/route'
import { consentOf, fetchConsentForm } from '@/lib/consent'

const post = (run: (request: Request) => Promise<Response>, body: unknown) => run(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }))
beforeEach(() => { Object.assign(state, { user: { id: 'mum' }, account: true, rpcError: null, calls: [], tags: 0 }) })

describe('the words and how it stands', () => {
  const client = (answer: unknown) => ({ rpc: async (...call: unknown[]) => { state.calls.push(call); return answer } }) as never
  const texts = { th: { health: { title: 'ไทย', body: 'ก' } }, en: { health: { title: 'English', body: 'a' } } }

  it('come in the reader\'s language, for the children asked about', async () => {
    const form = await fetchConsentForm(client({ data: { version: 'v1', texts, people: { kid: { adult: false, health: true, public: false } } }, error: null }), ['kid'], 'en')
    expect(state.calls).toEqual([['consent_form', { p_athlete_ids: ['kid'] }]])
    expect(form?.texts.health.title).toBe('English')
    expect(consentOf(form!, 'kid').health).toBe(true)
    expect(consentOf(form!, 'somebody else')).toEqual({ adult: false, health: false, public: false })
  })

  it('are nothing while no version is on, and before sql/138', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchConsentForm(client({ data: null, error: null }), [], 'th')).toBeNull()
    expect(await fetchConsentForm(client({ data: null, error: { code: 'PGRST202' } }), [], 'th')).toBeNull()
    expect(spy).not.toHaveBeenCalled()
    expect(await fetchConsentForm(client({ data: null, error: { code: '57014' } }), [], 'th')).toBeNull()
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})

describe('a guardian\'s request with boxes', () => {
  const body = { athleteEmail: 'child@example.com', consent: true, version: 'v1', health: true }

  it('sends the version that was read and the boxes that were ticked, no more', async () => {
    expect((await post(ask, body)).status).toBe(200)
    expect(state.calls).toEqual([['request_guardian_link_with_consents', { p_athlete_email: 'child@example.com', p_version: 'v1', p_health: true, p_public: false }]])
  })

  it('without the first box nothing is sent', async () => {
    expect((await post(ask, { ...body, consent: false })).status).toBe(400)
    expect(state.calls).toEqual([])
  })

  it('words that changed meanwhile, or a page from before the boxes: says to read and choose again', async () => {
    for (const [sent, message] of [[body, 'CONSENT_TEXT_CHANGED'], [{ athleteEmail: 'child@example.com', consent: true }, 'permission denied for function request_guardian_link']] as const) {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      state.rpcError = { code: '42501', message }
      const response = await post(ask, sent)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: th.apiErrors.consentTextChanged, code: 'consentTextChanged' })
      spy.mockRestore()
    }
  })
})

describe('giving one and taking it back', () => {
  const give = { athleteId: 'kid', purpose: 'health', given: true, version: 'v1' }

  it('sends what was chosen; only taking back refreshes the public pages', async () => {
    expect((await post(set, give)).status).toBe(200)
    expect(state.calls).toEqual([['set_consent', { p_athlete_id: 'kid', p_purpose: 'health', p_given: true, p_version: 'v1' }]])
    expect(state.tags).toBe(0)
    await post(set, { ...give, given: false })
    expect(state.tags).toBeGreaterThan(0)
  })

  it('anything else never reaches the database', async () => {
    for (const body of [null, { ...give, purpose: 'training' }, { ...give, given: 'yes' }, { ...give, athleteId: 7 }]) expect((await post(set, body)).status).toBe(400)
    state.user = null
    expect((await post(set, give)).status).toBe(401)
    Object.assign(state, { user: { id: 'mum' }, account: false })
    expect((await post(set, give)).status).toBe(429)
    expect(state.calls).toEqual([])
  })

  it('a refusal is said in plain words, in both languages', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const [message, status, code] of [['CONSENT_TEXT_CHANGED', 409, 'consentTextChanged'], ['CONSENT_NOT_ALLOWED', 403, 'consentNotAllowed'], ['timeout', 400, 'consentFailed']] as const) {
      state.rpcError = { message }
      const response = await post(set, give)
      expect([response.status, (await response.json()).code]).toEqual([status, code])
      expect(en.apiErrors[code]).toBeTruthy()
    }
    expect(state.tags).toBe(0)
    spy.mockRestore()
  })
})

describe('sql/137 and sql/138', () => {
  const sql = readFileSync('sql/138-consent-purposes-v1.sql', 'utf8')

  it('the words people agree to are in no file here: they are approved first, then written to the database', () => {
    expect(sql).not.toMatch(/insert into public\.consent_versions/)
    expect(sql).not.toMatch(/^select public\.start_consent_version/m)
  })

  it('only the three calls of the app are open to it', () => {
    const open = sql.match(/^grant execute on function ([\s\S]*?) to authenticated;/m)![1]
    expect([...open.matchAll(/public\.(\w+)\(/g)].map(match => match[1]).sort()).toEqual(['consent_form', 'request_guardian_link_with_consents', 'set_consent'])
  })

  it('the journal of invited adults keeps its own consent', () => {
    expect(readFileSync('sql/137-weight-not-kept-v1.sql', 'utf8').replace(/--[^\n]*/g, '')).not.toContain('training_measurements')
  })
})
