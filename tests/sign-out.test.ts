import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({ cookies: async () => ({
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  set: (name: string, value: string, options?: { maxAge?: number }) => { if (value && options?.maxAge !== 0) jar.set(name, value); else jar.delete(name) },
}) }))

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
const signedIn = (expiresIn: number) => {
  const expires_at = Math.floor(Date.now() / 1000) + expiresIn
  const access_token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: expires_at })}.x`
  jar.set('sb-localhost-auth-token', 'base64-' + part({ access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at, user: { id: 'u1' } }))
}

// A phone is shared by brothers and team mates. From auth-js 2.120 a sign-out that Supabase could not answer left the person
// signed in, and nothing said so (found in review, 27 Dec 2026).
describe('signing out', () => {
  beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54399'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); jar.clear() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  const answers: [string, () => Promise<Response>][] = [
    ['done', async () => new Response(null, { status: 204 })],
    ['a server error', async () => new Response('{}', { status: 500 })],
    ['too many requests', async () => new Response('{}', { status: 429 })],
    ['no connection', async () => { throw new TypeError('fetch failed') }],
  ]
  for (const [name, answer] of answers) {
    it(`ends on this phone when Supabase answers: ${name}`, async () => {
      signedIn(3600)
      const asked = vi.fn(answer)
      vi.stubGlobal('fetch', asked)
      const { POST } = await import('@/app/auth/signout/route')
      const answered = await POST(new Request('http://localhost/auth/signout', { method: 'POST' }))
      expect([...jar.keys()]).toEqual([])
      expect(asked).toHaveBeenCalled()
      expect(answered.headers.get('location')).toBe('http://localhost/')
    })
  }

  it('ends on this phone when the session has run out and cannot be renewed', async () => {
    signedIn(-60)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    const { POST } = await import('@/app/auth/signout/route')
    vi.useFakeTimers() // it asks again for some 25 s first
    const answered = POST(new Request('http://localhost/auth/signout', { method: 'POST' }))
    await vi.advanceTimersByTimeAsync(120_000)
    await answered
    expect([...jar.keys()]).toEqual([])
  })
})
