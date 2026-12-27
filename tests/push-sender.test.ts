import { createPublicKey, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { keepFor, publicKeyOf, PUSH_ADDRESS, sendPushes, signPass } from '@/lib/push-sender'

const db = vi.hoisted(() => ({ key: null as string | null, error: null as { code: string } | null, limited: false }))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: async () => ({ data: db.key, error: db.error }) }) }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => ({ allowed: !db.limited, retryAfterSeconds: 1 }) }))

const KEY = 'c9afa9d845ba75166b5c215767b1d6934e50c3db36e89b127b8a622b120f6721' // RFC 6979's test key
const X = '60fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb6', Y = '7903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299'
const FCM = 'https://fcm.googleapis.com/fcm/send/a', APPLE = 'https://web.push.apple.com/b', WINDOWS = 'https://sg2p.notify.windows.com/w/?token=c%2f'
const SITE = 'https://doensai.com'

describe('the pass for a push service (RFC 8292)', () => {
  it('is signed by the key whose public half the phone was given', () => {
    expect(Buffer.from(publicKeyOf(KEY), 'base64url').toString('hex')).toBe(`04${X}${Y}`)
    const now = Date.UTC(2027, 0, 4, 10), [head, claims, signature] = signPass(KEY, 'https://web.push.apple.com', SITE, now).split('.')
    const jwk = { kty: 'EC', crv: 'P-256', x: Buffer.from(X, 'hex').toString('base64url'), y: Buffer.from(Y, 'hex').toString('base64url') }
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
    const { aud, exp, sub } = JSON.parse(Buffer.from(claims, 'base64url').toString())
    expect([aud, sub]).toEqual(['https://web.push.apple.com', SITE])
    expect(exp - now / 1000).toBeLessThan(24 * 3600)
  })

  it('lets a phone that is off have it for two hours, and never after 20:00 in Thailand', () => {
    expect(keepFor(Date.UTC(2027, 0, 4, 10))).toBe(7200) // 17:00
    expect(keepFor(Date.UTC(2027, 0, 4, 12, 30))).toBe(1800) // 19:30
  })

  it('knocks with no content, and tells the dead phones from the ones that failed', async () => {
    const calls: [string, RequestInit][] = []
    const post = vi.fn(async (url: string, init: RequestInit) => { calls.push([url, init]); if (url === WINDOWS) throw new Error('no line'); return { status: url === FCM ? 201 : 410 } })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const answer = await sendPushes(KEY, [FCM, APPLE, WINDOWS], { 'https://fcm.googleapis.com': 'kept' }, SITE, post as never)
    expect(answer).toEqual({ publicKey: publicKeyOf(KEY), sent: 1, gone: [1], failed: [2] })
    expect(log.mock.calls.join()).toContain('push_failed')
    expect(log.mock.calls.join()).not.toContain('https://')
    log.mockRestore()
    for (const [, init] of calls) expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { Topic: 'training', Urgency: 'high' } })
    expect(calls.every(([, init]) => init.body === undefined)).toBe(true)
    expect((calls[0][1].headers as Record<string, string>).Authorization).toBe(`vapid t=kept, k=${publicKeyOf(KEY)}`)
  })
})

describe('/api/push', () => {
  const ask = async (body: unknown) => (await import('@/app/api/push/route')).POST(new Request('https://x.test/api/push', { method: 'POST', body: JSON.stringify(body) }))
  beforeEach(() => { vi.resetModules(); vi.unstubAllGlobals(); Object.assign(db, { key: publicKeyOf(KEY), error: null, limited: false }) })

  it('works only for the holder of the key the database publishes', async () => {
    const post = vi.fn(async () => ({ status: 201 })); vi.stubGlobal('fetch', post)
    expect((await ask({ key: '11'.repeat(32), endpoints: [FCM] })).status).toBe(403)
    db.limited = true
    expect((await ask({ key: '11'.repeat(32), endpoints: [FCM] })).status).toBe(429)
    expect(post).not.toHaveBeenCalled()
    expect(await (await ask({ key: KEY, endpoints: [FCM, APPLE], passes: {} })).json()).toMatchObject({ sent: 2, gone: [], failed: [] })
  })

  it('before the first key gives a key and passes, and sends nothing', async () => {
    const post = vi.fn(); vi.stubGlobal('fetch', post); db.key = null
    const first = await (await ask({ key: KEY, endpoints: [] })).json()
    expect(first.publicKey).toBe(publicKeyOf(KEY))
    expect(Object.keys(first.passes)).toContain('https://web.push.apple.com')
    expect((await ask({ key: KEY, endpoints: [FCM] })).status).toBe(403)
    expect(post).not.toHaveBeenCalled()
  })

  it('refuses any address but a push service, a bad key, too many, and a database that does not answer', async () => {
    for (const bad of ['https://localhost/x', 'http://fcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://user@evil.com/x', 'https://fcm.googleapis.com@evil.com/x']) expect((await ask({ key: KEY, endpoints: [bad] })).status, bad).toBe(400)
    for (const body of [null, {}, { key: 'x', endpoints: [] }, { key: KEY }, { key: '0'.repeat(64), endpoints: [] }, { key: KEY, endpoints: Array(501).fill(FCM) }, { key: KEY, endpoints: [], passes: { a: 'b\r\nc' } }]) expect((await ask(body)).status, JSON.stringify(body)?.slice(0, 60)).toBe(400)
    db.error = { code: '500' }
    expect((await ask({ key: KEY, endpoints: [] })).status).toBe(503)
  })

  it('takes the same addresses as the database', () => {
    const sql = readFileSync('sql/129-training-reminders-v1.sql', 'utf8').match(/endpoint ~ '([^']+)'/)![1]
    expect(PUSH_ADDRESS.source.replace(/\\\//g, '/')).toBe(sql)
  })
})
