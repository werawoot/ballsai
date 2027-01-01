import { NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { refreshPublicAthletePages } from '@/lib/public-cache'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'profile-visibility', limit: 20, windowSeconds: 5 * 60 }

// The profile form writes to the database itself, under RLS. After it opened or closed the
// profile it calls this, so the public pages follow now and not at their next refresh. It takes
// no input and changes no data.
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })
  refreshPublicAthletePages()
  return NextResponse.json({ ok: true })
}
