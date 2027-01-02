import type { SupabaseClient } from '@supabase/supabase-js'

// Which words the box at sign-in stands for: the dates printed on /terms and /privacy (tests/terms-acceptance.test.ts holds
// them to the words themselves). The database keeps who accepted which, and when (sql/144).
export const TERMS_VERSION = '2026-10-08'
export const PRIVACY_VERSION = '2026-12-15'

/** Carried through Google, Facebook or the link in the email, and read again at /auth/callback. */
export const TERMS_PARAM = `${TERMS_VERSION}_${PRIVACY_VERSION}`
export const acceptedNow = (value: string | null) => value === TERMS_PARAM

const NOT_YET = ['PGRST202', '42883']

/** Records it for the person who just signed in. Recording twice is one row; a failure never stops the sign-in. */
export async function recordTerms(client: SupabaseClient): Promise<void> {
  for (let left = 2; left > 0; left--) {
    const { error } = await client.rpc('accept_terms', { p_terms: TERMS_VERSION, p_privacy: PRIVACY_VERSION })
      .then(answer => answer, () => ({ error: { code: 'network' } }))
    if (!error || NOT_YET.includes(error.code ?? '')) return
    if (left === 1) console.error(JSON.stringify({ level: 'error', event: 'terms_record_failed', code: error.code ?? null }))
  }
}
