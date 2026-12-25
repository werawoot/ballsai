import type { SupabaseClient } from '@supabase/supabase-js'
import type { Effort } from './guided-run'
import type { Unsaved } from './saved-run'

// One guided session into training_checkins. One insert: the database refuses a second check-in for the
// same enrolment and day, so a retry or a double tap changes nothing.
export type SaveResult =
  /** `verified`: this session's own time and effort are what was stored. */
  | { ok: true; already: boolean; verified: boolean }
  | { ok: false; error: { code?: string; message?: string } }

export async function saveSession(client: SupabaseClient, session: Unsaved, effort: Effort | null): Promise<SaveResult> {
  const base = { enrollment_id: session.enrollmentId, athlete_id: session.userId, session_date: session.date, drills_done: session.drills }
  const first = await client.from('training_checkins').insert({ ...base, seconds_trained: session.seconds, effort })
    .select('seconds_trained, effort').single()
  let error = first.error
  // Before SQL123 the two columns do not exist (PostgREST PGRST204, Postgres 42703): save what we can.
  if (error && (error.code === 'PGRST204' || error.code === '42703')) error = (await client.from('training_checkins').insert(base)).error
  // 23505: already checked in for that day (another tab, a retry). The session is done either way, but
  // these minutes were not the ones saved, so nobody claims them.
  if (error?.code === '23505') return { ok: true, already: true, verified: false }
  if (error) return { ok: false, error }
  return { ok: true, already: false, verified: first.data?.seconds_trained === session.seconds && first.data?.effort === effort }
}
