import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { parseSlipReview, slipReviewRpcError } from '@/lib/admin-tournaments'
import { logServerError, logServerEvent } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-slip-review', limit: 60, windowSeconds: 5 * 60 }

// An admin confirms or rejects a slip waiting on an organizer (owner, 3 Dec 2026; sql/118). The
// function checks the admin role, locks the payment and the team, refuses a slip or team no longer
// waiting (an organizer's decision stands), decides through the organizer's own function, and writes
// the audit entry with the reason.
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const review = parseSlipReview(await request.json().catch(() => null))
  if (review === 'reason') return apiError('slipReviewReasonRequired', 400)
  if (!review) return apiError('requestInvalid', 400)

  const { data, error } = await db.rpc('admin_review_payment', { p_payment_id: review.paymentId, p_decision: review.decision, p_reason: review.reason })
  if (error) {
    const known = slipReviewRpcError(error)
    if (known) return apiError(known.code, known.status)
    logServerError({ event: 'admin_slip_review_failed', userId: user.id, route: '/api/admin/payments', metadata: { paymentId: review.paymentId, code: error.code ?? null }, error })
    return apiError('requestInvalid', 400)
  }
  logServerEvent({ event: 'admin_slip_reviewed', userId: user.id, route: '/api/admin/payments', metadata: { paymentId: review.paymentId, decision: review.decision } })
  return NextResponse.json({ ok: true, status: data })
}
