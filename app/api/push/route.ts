import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { siteUrl } from '@/lib/seo'
import { BATCH, PUSH_ADDRESS, publicKeyOf, sendPushes, usualPasses, type Passes } from '@/lib/push-sender'

// Called once a minute by our own database (sql/129, send_training_reminders), never by a page. The database holds the
// sending key; this route proves the caller is that database by working out the key's public half and comparing it with the
// one the database publishes. So the app keeps no secret for this, and nobody else can make it send.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Kept five minutes, so a new key takes over by itself; "none yet" half a minute, so no caller makes us ask for each call.
let published: { key: string | null; until: number } | null = null
async function publishedKey() {
  if (published && published.until > Date.now()) return published.key
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.rpc('push_public_key')
  if (error) throw new Error(error.code)
  const key = typeof data === 'string' ? data : null
  published = { key, until: Date.now() + (key ? 300_000 : 30_000) }
  return key
}

const refuse = (status: number) => NextResponse.json({ error: 'refused' }, { status })
const isPasses = (value: unknown): value is Passes => typeof value === 'object' && value !== null && Object.values(value).every(pass => typeof pass === 'string' && /^[\w.-]{1,1000}$/.test(pass))

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { key?: unknown; endpoints?: unknown; passes?: unknown } | null
  const { key, endpoints, passes = {} } = body ?? {}
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key) || !isPasses(passes)
    || !Array.isArray(endpoints) || endpoints.length > BATCH || !endpoints.every(item => typeof item === 'string' && PUSH_ADDRESS.test(item))) return refuse(400)
  let mine: string, theirs: string | null
  try { mine = publicKeyOf(key) } catch { return refuse(400) }
  try { theirs = await publishedKey() } catch { return refuse(503) }
  // The very first call, before the database knows its public key, may ask for that key and nothing else.
  if (theirs ? mine !== theirs : endpoints.length > 0) {
    const { allowed } = await checkRateLimit(request, { scope: 'push', limit: 10, windowSeconds: 60 })
    return refuse(allowed ? 403 : 429)
  }
  if (endpoints.length === 0) return NextResponse.json({ publicKey: mine, passes: usualPasses(key, siteUrl()), sent: 0, gone: [], failed: [] })
  const answer = await sendPushes(key, endpoints, passes, siteUrl())
  if (answer.failed.length > 0) console.error(JSON.stringify({ level: 'error', event: 'push_failed', failed: answer.failed.length, of: endpoints.length }))
  return NextResponse.json(answer)
}
