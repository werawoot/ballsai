// /admin/users (sql/113). admin_find_accounts decides, masks and audits; this repeats its query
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
