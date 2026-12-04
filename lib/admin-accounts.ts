// /admin/users (sql/113, sql/120). admin_find_accounts decides, masks and audits; this repeats its query
// rules so the page can say what is wrong before a round trip, and words its refusals.

export type AccountSearch =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'email' | 'name'; query: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function accountSearch(raw: string | undefined): AccountSearch {
  const query = (raw ?? '').trim()
  if (!query) return { kind: 'none' }
  if (query.includes('@')) return query.length <= 254 && EMAIL.test(query) ? { kind: 'email', query } : { kind: 'invalid' }
  const length = [...query].length
  return length >= 3 && length <= 60 ? { kind: 'name', query } : { kind: 'invalid' }
}

export type AccountSearchProblem = 'searchInvalid' | 'adminRequired' | 'notReady' | 'failed'

export function accountSearchError(error: { code?: string | null; message?: string | null }): AccountSearchProblem {
  if (['PGRST202', '42883'].includes(error.code ?? '')) return 'notReady'
  const message = error.message ?? ''
  if (message.includes('SEARCH_INVALID')) return 'searchInvalid'
  if (message.includes('ADMIN_REQUIRED')) return 'adminRequired'
  return 'failed'
}

export type AccountRow = {
  id: string
  full_name: string | null
  display_name: string | null
  email_masked: string | null
  role: string
  created_at: string
  has_athlete_profile: boolean
  is_public: boolean
  organizer_request: string | null
  deletion_requested_at: string | null
  birth_date_set: boolean
  is_minor: boolean
  guardian_consent_recorded: boolean
}

export function displayName(row: { full_name: string | null; display_name: string | null }): string {
  return row.full_name?.trim() || row.display_name?.trim() || ''
}

// --- Control of accounts (sql/120; owner, 4 Dec 2026) ----------------------------------------

export const ACCOUNT_FILTERS = ['all', 'user', 'organizer', 'admin', 'suspended', 'hidden'] as const
export type AccountFilter = (typeof ACCOUNT_FILTERS)[number]

/** A list chip: a role, a state (suspended, hidden), or everyone. Anything unknown is everyone. */
export function accountListFilter(raw: unknown): { filter: AccountFilter; role: 'user' | 'organizer' | 'admin' | null; state: 'suspended' | 'hidden' | null } {
  const filter = (ACCOUNT_FILTERS as readonly string[]).includes(raw as string) ? raw as AccountFilter : 'all'
  if (filter === 'suspended' || filter === 'hidden') return { filter, role: null, state: filter }
  return { filter, role: filter === 'all' ? null : filter, state: null }
}

export type AccountControls = {
  id: string
  suspended_at: string | null
  suspension_reason: string | null
  profile_hidden_at: string | null
  profile_hidden_reason: string | null
  account_closed: boolean
}

/** The actions a page may offer, and the function each one calls. Making an admin is not one:
 * that stays in the Supabase SQL editor (owner: "ผู้จัดเท่านั้น"). Revoking an organizer is
 * revoke_organizer_access (sql/89), offered by OrganizerDecisionList. */
export const ACCOUNT_ACTION_RPC = {
  suspend: 'admin_suspend_account',
  unsuspend: 'admin_unsuspend_account',
  hide: 'admin_hide_athlete_profile',
  unhide: 'admin_unhide_athlete_profile',
  make_organizer: 'admin_make_organizer',
} as const
export type AccountAction = keyof typeof ACCOUNT_ACTION_RPC

export const parseAccountAction = (raw: unknown): AccountAction | null =>
  typeof raw === 'string' && Object.hasOwn(ACCOUNT_ACTION_RPC, raw) ? raw as AccountAction : null

/** The reason every action needs: trimmed, 3 to 500 characters (as sql/120). */
export function accountReason(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const reason = raw.trim()
  const length = [...reason].length
  return length >= 3 && length <= 500 ? reason : null
}

/** What the database would allow on this account, in the order the page shows them. */
export function availableActions(row: AccountRow, controls: AccountControls | undefined, viewerId: string): AccountAction[] {
  if (!controls || controls.account_closed || row.id === viewerId || row.role === 'admin') return []
  const actions: AccountAction[] = [controls.suspended_at ? 'unsuspend' : 'suspend']
  if (controls.profile_hidden_at) actions.push('unhide')
  else if (row.has_athlete_profile) actions.push('hide')
  if (row.role === 'user' && !controls.suspended_at) actions.push('make_organizer')
  return actions
}

export type AccountActionProblem = 'ownAccount' | 'adminTarget' | 'accountClosed' | 'alreadyDone' | 'suspendedFirst' | 'reasonRequired' | 'notFound' | 'adminRequired' | 'notReady' | 'failed'

export function accountActionProblem(error: { code?: string | null; message?: string | null }): AccountActionProblem {
  if (['PGRST202', '42883'].includes(error.code ?? '')) return 'notReady'
  const message = error.message ?? ''
  if (message.includes('OWN_ACCOUNT')) return 'ownAccount'
  if (message.includes('ADMIN_TARGET')) return 'adminTarget'
  if (message.includes('ACCOUNT_CLOSED')) return 'accountClosed'
  if (/ALREADY_SUSPENDED|NOT_SUSPENDED|ALREADY_HIDDEN|NOT_HIDDEN|NOT_A_USER/.test(message)) return 'alreadyDone'
  if (message.includes('ACCOUNT_SUSPENDED')) return 'suspendedFirst'
  if (message.includes('REASON_REQUIRED')) return 'reasonRequired'
  if (/ACCOUNT_NOT_FOUND|ATHLETE_NOT_FOUND/.test(message)) return 'notFound'
  if (message.includes('ADMIN_REQUIRED')) return 'adminRequired'
  return 'failed'
}
