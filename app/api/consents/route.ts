import { NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { refreshPublicAthletePages } from '@/lib/public-cache'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'consent', limit: 30, windowSeconds: 5 * 60 }

// Gives or takes back one consent for one athlete. Who may, and what goes with a consent taken back, is the database's (sql/138).
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { athleteId?: unknown; purpose?: unknown; given?: unknown; version?: unknown } | null
  if (typeof body?.athleteId !== 'string' || (body.purpose !== 'health' && body.purpose !== 'public') || typeof body.given !== 'boolean') return apiError('consentFailed', 400)
  const { error } = await supabase.rpc('set_consent', { p_athlete_id: body.athleteId, p_purpose: body.purpose, p_given: body.given, p_version: typeof body.version === 'string' ? body.version : null })
  if (!error) {
    // The height, or the whole profile, is off the public pages now and not at their next refresh.
    if (!body.given) refreshPublicAthletePages()
    return NextResponse.json({ ok: true })
  }
  if (error.message.includes('CONSENT_TEXT_CHANGED')) return apiError('consentTextChanged', 409)
  if (error.message.includes('CONSENT_NOT_ALLOWED')) return apiError('consentNotAllowed', 403)
  console.error(JSON.stringify({ level: 'error', event: 'set_consent_failed', code: error.code ?? null }))
  return apiError('consentFailed', 400)
}
