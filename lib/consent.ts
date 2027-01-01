import type { SupabaseClient } from '@supabase/supabase-js'

// Three separate consents (sql/138, owner 1 Jan 2027). The words people agree to live in the database, not here, and the app
// asks only while a version of them is on: null means none is, and every page is as it was before.

export type ConsentPurpose = 'training' | 'health' | 'public'
/** What a guardian or the athlete may leave out, and take back on its own. */
export type OptionalConsent = Exclude<ConsentPurpose, 'training'>
export type ConsentText = { title: string; body: string }
export type ConsentState = { adult: boolean; health: boolean; public: boolean }
export type ConsentForm = { version: string; texts: Record<ConsentPurpose, ConsentText>; people: Record<string, ConsentState> }

const NOT_YET = ['PGRST202', '42883']

/** The words in the reader's language, and how it stands for these athletes: oneself, or linked children. */
export async function fetchConsentForm(client: SupabaseClient, athleteIds: string[], locale: string): Promise<ConsentForm | null> {
  const { data, error } = await client.rpc('consent_form', { p_athlete_ids: athleteIds })
  // A failed read shows the page without the boxes; the database still keeps nothing a consent does not cover.
  if (error && !NOT_YET.includes(error.code ?? '')) console.error(JSON.stringify({ level: 'error', event: 'consent_form_failed', code: error.code ?? null }))
  if (error || !data) return null
  const form = data as { version: string; texts: Record<string, ConsentForm['texts']>; people: ConsentForm['people'] }
  return { version: form.version, texts: form.texts[locale] ?? form.texts.th, people: form.people }
}

export const NO_CONSENT: ConsentState = { adult: false, health: false, public: false }
export const consentOf = (form: ConsentForm, athleteId: string): ConsentState => form.people[athleteId] ?? NO_CONSENT
