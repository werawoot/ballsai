import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { accountSearch, accountSearchError, type AccountRow } from '@/lib/admin-accounts'
import { logServerError } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-accounts', limit: 120, windowSeconds: 5 * 60 }
const PAGE_SIZE = 25
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// /admin/users searches here by POST, so a typed email never sits in a URL, the browser history or
// a request log (review, 2 Dec 2026). admin_find_accounts (sql/113-115) checks the admin role,
// masks every email and audits the accounts returned. Organizers come back with the organization
// they were approved for, if any (sql/89).
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { query?: unknown; after?: unknown } | null
  const search = accountSearch(typeof body?.query === 'string' ? body.query : '')
  if (search.kind !== 'email' && search.kind !== 'name') return NextResponse.json({ problem: 'searchInvalid' }, { status: 400 })
  const after = typeof body?.after === 'string' && UUID.test(body.after) ? body.after : null

  const { data, error } = await db.rpc('admin_find_accounts', { p_query: search.query, p_after: after, p_limit: PAGE_SIZE + 1 })
  if (error) {
    const problem = accountSearchError(error)
    if (problem === 'failed') logServerError({ event: 'admin_account_search_failed', userId: user.id, route: '/api/admin/accounts', error })
    return NextResponse.json({ problem }, { status: problem === 'adminRequired' ? 403 : problem === 'notReady' ? 503 : problem === 'searchInvalid' ? 400 : 500 })
  }
  const rows = (data ?? []) as AccountRow[]
  const shown = rows.slice(0, PAGE_SIZE)
  const organizerIds = shown.filter(row => row.role === 'organizer').map(row => row.id)
  const orgs: Record<string, { orgName: string; province: string }> = {}
  if (organizerIds.length) {
    const { data: approved } = await db.from('organizer_requests').select('user_id, org_name, province, created_at')
      .eq('status', 'approved').in('user_id', organizerIds).order('created_at', { ascending: true })
    for (const row of (approved ?? []) as { user_id: string; org_name: string; province: string }[]) orgs[row.user_id] = { orgName: row.org_name, province: row.province }
  }
  return NextResponse.json({ rows: shown, hasNext: rows.length > PAGE_SIZE, orgs })
}
