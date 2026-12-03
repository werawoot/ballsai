import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { deletionRpcError } from '@/lib/account-deletion'
import { logServerError, logServerEvent } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-deletions', limit: 60, windowSeconds: 5 * 60 }

// An admin closes a PDPA deletion request (sql/111, sql/119). The function checks the admin role,
// takes a row lock, refuses a closed request or one whose athlete data is still there, removes the
// sign-in account (or locks it and strips its name and email when others' records point to it), and
// writes the audit entry. Nothing is left to do by hand in Supabase (T68, owner 3 Dec 2026).
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { requestId?: unknown } | null
  const requestId = body?.requestId
  if (typeof requestId !== 'number' || !Number.isSafeInteger(requestId) || requestId < 1) return apiError('requestInvalid', 400)

  const { data, error } = await db.rpc('complete_account_deletion_request', { p_request_id: requestId })
  if (error) {
    const known = deletionRpcError(error)
    if (known) return apiError(known.code, known.status)
    logServerError({ event: 'admin_deletion_close_failed', userId: user.id, route: '/api/admin/deletions', error })
    return apiError('requestInvalid', 400)
  }
  // sql/119: 'deleted' (the sign-in account is gone) or 'locked' (others' records point to it, so it
  // is locked and its name and email removed instead). Before sql/119 there is no outcome.
  const outcome = (data as { outcome?: unknown } | null)?.outcome
  const known = outcome === 'deleted' || outcome === 'locked' ? outcome : null
  logServerEvent({ event: 'admin_deletion_closed', userId: user.id, route: '/api/admin/deletions', metadata: { requestId: String(requestId), outcome: known ?? 'none' } })
  return NextResponse.json({ ok: true, outcome: known })
}
