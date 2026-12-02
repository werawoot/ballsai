import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { deletionRpcError } from '@/lib/account-deletion'
import { logServerError, logServerEvent } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-deletions', limit: 60, windowSeconds: 5 * 60 }

// An admin closes a PDPA deletion request (sql/111). The function checks the admin role, takes a
// row lock, refuses a closed request or one whose athlete data is still there, and writes the
// audit entry; the sign-in account is then removed by hand in Supabase Auth.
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

  const { error } = await db.rpc('complete_account_deletion_request', { p_request_id: requestId })
  if (error) {
    const known = deletionRpcError(error)
    if (known) return apiError(known.code, known.status)
    logServerError({ event: 'admin_deletion_close_failed', userId: user.id, route: '/api/admin/deletions', error })
    return apiError('requestInvalid', 400)
  }
  logServerEvent({ event: 'admin_deletion_closed', userId: user.id, route: '/api/admin/deletions', metadata: { requestId: String(requestId) } })
  return NextResponse.json({ ok: true })
}
