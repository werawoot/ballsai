import type { SupabaseClient } from '@supabase/supabase-js'
import type { Effort } from './guided-run'
import { deviceStore, dropRun, type Unsaved } from './saved-run'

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

// What the database refuses however often it is asked (sql/63, sql/127): a day or an enrolment it no longer takes,
// or an under-11 whose guardian link has ended. Any other error may pass the next time.
const REFUSED = ['P0001', '23514', '42501']

/** Sends what only this phone holds, before the programme it belongs to is stopped or its days change. `saved`: the days
 * now in the database. `lost`: one was refused for good. Null when one could not be sent now: nothing should go on. */
export async function sendUnsaved(client: SupabaseClient, unsaved: Unsaved[]): Promise<{ saved: string[]; lost: boolean } | null> {
  const saved: string[] = []
  let lost = false
  for (const session of unsaved) {
    const result = await saveSession(client, session, null)
    if (result.ok) { dropRun(deviceStore, session); saved.push(session.date) }
    else if (REFUSED.includes(result.error.code ?? '')) lost = true
    else return null
  }
  return { saved, lost }
}
