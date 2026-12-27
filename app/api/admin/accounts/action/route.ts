import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { ACCOUNT_ACTION_RPC, accountActionProblem, accountReason, parseAccountAction } from '@/lib/admin-accounts'
import { logServerError } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-account-action', limit: 60, windowSeconds: 5 * 60 }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// /admin/users acts on an account here (owner, 4 Dec 2026): suspend or lift, hide an athlete
// profile or unhide it, make a user an organizer. The sql/120 functions check the admin role, the
// reason, the account (never one's own, an admin or a closed one), lock it, write the audit entry
// and tell the person; this route only picks the function.
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { userId?: unknown; action?: unknown; reason?: unknown } | null
  const action = parseAccountAction(body?.action)
  const userId = typeof body?.userId === 'string' && UUID.test(body.userId) ? body.userId : null
  if (!action || !userId) return NextResponse.json({ problem: 'failed' }, { status: 400 })
  const reason = accountReason(body?.reason)
  if (!reason) return NextResponse.json({ problem: 'reasonRequired' }, { status: 400 })

  const { error } = await db.rpc(ACCOUNT_ACTION_RPC[action], { p_user_id: userId, p_reason: reason })
  if (error) {
    const problem = accountActionProblem(error)
    if (problem === 'failed') logServerError({ event: 'admin_account_action_failed', userId: user.id, route: '/api/admin/accounts/action', error })
    const status = problem === 'adminRequired' || problem === 'ownAccount' || problem === 'adminTarget' ? 403
      : problem === 'notReady' ? 503 : problem === 'notFound' ? 404 : problem === 'failed' ? 500 : 409
    return NextResponse.json({ problem }, { status })
  }
  // A hide takes the athlete off the cached public ranking, player and directory pages at once,
  // not after their 60 s cache (lib/public-data.ts); an unhide brings the rank rows back.
  if (action === 'hide' || action === 'unhide') {
    revalidateTag('public-ranking', { expire: 0 })
    revalidateTag('public-athletes', { expire: 0 })
    revalidateTag('public-player', { expire: 0 })
  }
  return NextResponse.json({ ok: true, action })
}
