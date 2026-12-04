import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError } from '@/lib/api-error'
import { accountListFilter, accountSearch, accountSearchError, type AccountControls, type AccountRow } from '@/lib/admin-accounts'
import { logServerError } from '@/lib/monitoring'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'admin-accounts', limit: 120, windowSeconds: 5 * 60 }
const PAGE_SIZE = 25
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// /admin/users searches here by POST, so a typed email never sits in a URL, the browser history or
// a request log (review, 2 Dec 2026). admin_find_accounts (sql/113-115) checks the admin role,
// masks every email and audits the accounts returned. Organizers come back with the organization
// they were approved for, if any (sql/89). Without a query it lists every account a page at a time,
// newest first, by role or state (admin_list_accounts, sql/120; owner, 4 Dec 2026), and each row
// comes back with what can be done to it (admin_account_controls).
export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { query?: unknown; after?: unknown; filter?: unknown; before?: unknown } | null
  const search = accountSearch(typeof body?.query === 'string' ? body.query : '')
  if (search.kind === 'invalid') return NextResponse.json({ problem: 'searchInvalid' }, { status: 400 })
  const after = typeof body?.after === 'string' && UUID.test(body.after) ? body.after : null
  const list = accountListFilter(body?.filter)
  const before = body?.before as { created?: unknown; id?: unknown } | undefined
  const beforeCreated = typeof before?.created === 'string' && !Number.isNaN(Date.parse(before.created)) ? before.created : null
  const beforeId = typeof before?.id === 'string' && UUID.test(before.id) ? before.id : null

  const { data, error } = search.kind === 'none'
    ? await db.rpc('admin_list_accounts', { p_role: list.role, p_state: list.state, p_before_created: beforeCreated && beforeId ? beforeCreated : null, p_before_id: beforeCreated && beforeId ? beforeId : null, p_limit: PAGE_SIZE + 1 })
    : await db.rpc('admin_find_accounts', { p_query: search.query, p_after: after, p_limit: PAGE_SIZE + 1 })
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
  // What can be done to each account shown; before sql/120 there is nothing, and the page says so.
  const controls: Record<string, AccountControls> = {}
  let controlsReady = true
  if (shown.length) {
    const { data: states, error: statesError } = await db.rpc('admin_account_controls', { p_ids: shown.map(row => row.id) })
    if (statesError) {
      controlsReady = false
      if (!['PGRST202', '42883'].includes(statesError.code ?? '')) logServerError({ event: 'admin_account_controls_failed', userId: user.id, route: '/api/admin/accounts', error: statesError })
    }
    for (const state of (states ?? []) as AccountControls[]) controls[state.id] = state
  }
  return NextResponse.json({ rows: shown, hasNext: rows.length > PAGE_SIZE, orgs, controls, controlsReady, viewerId: user.id })
}
