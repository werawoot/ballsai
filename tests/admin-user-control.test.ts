import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  accountActionProblem,
  accountListFilter,
  accountReason,
  availableActions,
  parseAccountAction,
  ACCOUNT_ACTION_RPC,
  type AccountControls,
  type AccountRow,
} from '@/lib/admin-accounts'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// Admin control of accounts (owner, 4 Dec 2026: "หน้า admin ไม่เห็นจะควบคุม user ได้เลย", then all
// four: list everyone, suspend until lifted, hide an athlete profile until unhidden, make an
// organizer). The database decides (sql/120); the page offers only what the database would allow.

const row = (over: Partial<AccountRow> = {}): AccountRow => ({
  id: '00000000-0000-4000-8000-0000000000c1', full_name: 'Kit', display_name: null, email_masked: 'k***@example.test',
  role: 'user', created_at: '2026-03-01T00:00:00Z', has_athlete_profile: true, is_public: true, organizer_request: null,
  deletion_requested_at: null, birth_date_set: true, is_minor: false, guardian_consent_recorded: false, ...over,
})
const controls = (over: Partial<AccountControls> = {}): AccountControls => ({
  id: '00000000-0000-4000-8000-0000000000c1', suspended_at: null, suspension_reason: null,
  profile_hidden_at: null, profile_hidden_reason: null, account_closed: false, ...over,
})
const ADMIN = '00000000-0000-4000-8000-0000000000a1'

describe('the account list filters', () => {
  it('maps each chip to a role or a state, and anything else to everyone', () => {
    expect(accountListFilter('organizer')).toEqual({ filter: 'organizer', role: 'organizer', state: null })
    expect(accountListFilter('suspended')).toEqual({ filter: 'suspended', role: null, state: 'suspended' })
    expect(accountListFilter('hidden')).toEqual({ filter: 'hidden', role: null, state: 'hidden' })
    expect(accountListFilter('requested')).toEqual({ filter: 'requested', role: null, state: 'requested' })
    expect(accountListFilter('drop table')).toEqual({ filter: 'all', role: null, state: null })
    expect(accountListFilter(undefined)).toEqual({ filter: 'all', role: null, state: null })
  })
})

describe('what an admin may do to an account', () => {
  it('offers suspend, hide and make organizer to an ordinary athlete', () => {
    expect(availableActions(row(), controls(), ADMIN)).toEqual(['suspend', 'hide', 'make_organizer'])
  })

  it('offers lifting what is in place', () => {
    expect(availableActions(row(), controls({ suspended_at: '2026-12-04T00:00:00Z', profile_hidden_at: '2026-12-04T00:00:00Z' }), ADMIN))
      .toEqual(['unsuspend', 'unhide', 'make_organizer'])
  })

  it('offers no hide without an athlete profile, and no organizer role to an organizer', () => {
    expect(availableActions(row({ has_athlete_profile: false, role: 'organizer' }), controls(), ADMIN)).toEqual(['suspend'])
  })

  it('offers nothing on their own account, an admin, or a closed account', () => {
    expect(availableActions(row({ id: ADMIN }), controls({ id: ADMIN }), ADMIN)).toEqual([])
    expect(availableActions(row({ role: 'admin' }), controls(), ADMIN)).toEqual([])
    expect(availableActions(row(), controls({ account_closed: true }), ADMIN)).toEqual([])
    expect(availableActions(row(), undefined, ADMIN)).toEqual([])
  })

  it('never offers making an admin', () => {
    expect(Object.keys(ACCOUNT_ACTION_RPC).sort()).toEqual(['hide', 'make_organizer', 'suspend', 'unhide', 'unsuspend'])
    expect(parseAccountAction('make_admin')).toBeNull()
    expect(parseAccountAction('suspend')).toBe('suspend')
  })
})

describe('the reason', () => {
  it('is required, trimmed, 3 to 500 characters', () => {
    expect(accountReason('  ok  ')).toBeNull()
    expect(accountReason('  spam links  ')).toBe('spam links')
    expect(accountReason('x'.repeat(501))).toBeNull()
    expect(accountReason(42)).toBeNull()
  })
})

describe('refusals from the database', () => {
  it('names each one the page can explain', () => {
    expect(accountActionProblem({ message: 'OWN_ACCOUNT' })).toBe('ownAccount')
    expect(accountActionProblem({ message: 'ADMIN_TARGET' })).toBe('adminTarget')
    expect(accountActionProblem({ message: 'ACCOUNT_CLOSED' })).toBe('accountClosed')
    expect(accountActionProblem({ message: 'ALREADY_SUSPENDED' })).toBe('alreadyDone')
    expect(accountActionProblem({ message: 'NOT_HIDDEN' })).toBe('alreadyDone')
    expect(accountActionProblem({ message: 'REASON_REQUIRED' })).toBe('reasonRequired')
    expect(accountActionProblem({ code: 'PGRST202', message: '' })).toBe('notReady')
    expect(accountActionProblem({ message: 'boom' })).toBe('failed')
  })

  it('has words for each, in Thai and English', () => {
    for (const key of ['ownAccount', 'adminTarget', 'accountClosed', 'alreadyDone', 'reasonRequired', 'notReady', 'failed']) {
      expect(th.adminUsers.actionProblems, key).toHaveProperty(key)
      expect(en.adminUsers.actionProblems, key).toHaveProperty(key)
    }
  })
})

describe('the routes', () => {
  const list = readFileSync('app/api/admin/accounts/route.ts', 'utf8')
  const action = readFileSync('app/api/admin/accounts/action/route.ts', 'utf8')

  it('lists through admin_list_accounts and adds what can be done', () => {
    expect(list).toMatch(/admin_list_accounts/)
    expect(list).toMatch(/admin_account_controls/)
  })

  it('acts only through the database functions, by POST, behind a rate limit', () => {
    expect(action).toMatch(/export async function POST/)
    expect(action).toMatch(/checkUserRateLimit/)
    expect(action).toMatch(/ACCOUNT_ACTION_RPC\[/)
    expect(action).not.toMatch(/from\('profiles'\)|from\('account_suspensions'\)|\.update\(/)
    // A hide must not wait for the 60 s public cache.
    expect(action).toMatch(/revalidateTag\('public-ranking', \{ expire: 0 \}\)/)
    expect(action).toMatch(/revalidateTag\('public-player', \{ expire: 0 \}\)/)
  })
})

describe('the athlete whose profile an admin hid', () => {
  const page = readFileSync('app/profile/edit/page.tsx', 'utf8')
  const form = readFileSync('app/profile/EditProfileForm.tsx', 'utf8')

  it('sees why, and cannot switch the profile public', () => {
    expect(page).toMatch(/from\('athlete_profile_holds'\)\.select\('reason'\)\.eq\('user_id', user\.id\)/)
    expect(form).toMatch(/const canPublish = !adminHold &&/)
    expect(form).toMatch(/PROFILE_HIDDEN_BY_ADMIN'\)\) return 'hiddenByAdmin'/)
    expect(th.profileEdit.privacy.hiddenByAdmin).toContain('{reason}')
    expect(en.profileEdit.privacy.hiddenByAdmin).toContain('{reason}')
  })
})
