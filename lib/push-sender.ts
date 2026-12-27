import { createECDH, createPrivateKey, sign } from 'node:crypto'

// Sends the training reminders (sql/129, ADR-017 decision 21): a Web Push with no content, signed as RFC 8292 (VAPID) asks.
// With no content there is nothing to encrypt and nothing about anyone to leak: the words are on the phone (public/push-sw.js).
// docs/research/training-reminders-2026-12-27.md has the sources.

export const BATCH = 500
const AT_ONCE = 50
const PASS_HOURS = 23 // a push service takes at most 24
/** Where a phone's address may be, as the check on push_devices.endpoint (sql/129) says it: nothing else is called. */
export const PUSH_ADDRESS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)\/[!-~]+$/
// The services nearly every phone here uses. Their passes are signed twice a day and kept by the database, because Apple
// takes new ones at most once an hour; any other is signed when it is needed.
const USUAL = ['https://fcm.googleapis.com', 'https://web.push.apple.com', 'https://updates.push.services.mozilla.com']

export type Passes = Record<string, string>
export type PushAnswer = { publicKey: string; passes?: Passes; sent: number; gone: number[]; failed: number[] }

/** The public half of the key, as the browser and the push services want it. */
export function publicKeyOf(privateKey: string): string {
  const curve = createECDH('prime256v1')
  curve.setPrivateKey(Buffer.from(privateKey, 'hex'))
  return curve.getPublicKey().toString('base64url')
}

/** A signed pass for one push service (RFC 8292). */
export function signPass(privateKey: string, service: string, site: string, now = Date.now()): string {
  const point = Buffer.from(publicKeyOf(privateKey), 'base64url')
  const key = createPrivateKey({ format: 'jwk', key: {
    kty: 'EC', crv: 'P-256', d: Buffer.from(privateKey, 'hex').toString('base64url'),
    x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url'),
  } })
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: service, exp: Math.floor(now / 1000) + PASS_HOURS * 3600, sub: site })}`
  return `${claims}.${sign('sha256', Buffer.from(claims), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

export const usualPasses = (privateKey: string, site: string): Passes => Object.fromEntries(USUAL.map(service => [service, signPass(privateKey, service, site)]))

/** Seconds a phone that is off may still get it: two hours, and never after 20:00 in Thailand. */
export function keepFor(now = Date.now()): number {
  const seconds = Math.floor(now / 1000 + 7 * 3600) % 86400
  return Math.min(7200, Math.max(60, 20 * 3600 - seconds))
}

/** Knocks on every phone once. Nothing is tried twice: a reminder missed is better than two.
 * `gone` and `failed` are places in the list. */
export async function sendPushes(privateKey: string, endpoints: string[], passes: Passes, site: string, post: typeof fetch = fetch): Promise<PushAnswer> {
  const publicKey = publicKeyOf(privateKey), known = { ...passes }, ttl = String(keepFor()), refused = new Set<number>()
  const answer: PushAnswer = { publicKey, sent: 0, gone: [], failed: [] }
  let next = 0
  const work = async () => {
    while (next < endpoints.length) {
      const index = next++, endpoint = endpoints[index], service = new URL(endpoint).origin
      known[service] ??= signPass(privateKey, service, site)
      try {
        const { status } = await post(endpoint, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { TTL: ttl, Urgency: 'high', Topic: 'training', Authorization: `vapid t=${known[service]}, k=${publicKey}` },
        })
        if (status >= 200 && status < 300) answer.sent += 1
        else if (status === 404 || status === 410) answer.gone.push(index)
        else { answer.failed.push(index); refused.add(status) }
      } catch { answer.failed.push(index) }
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, endpoints.length) }, work))
  // The codes say what is wrong (403 is our pass, 429 is too many); the addresses stay out of the log.
  if (answer.failed.length > 0) console.error(JSON.stringify({ level: 'error', event: 'push_failed', failed: answer.failed.length, of: endpoints.length, codes: [...refused] }))
  return answer
}
