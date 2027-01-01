import type { SupabaseClient } from '@supabase/supabase-js'
import { readAll, type Page } from '../read-all'
import { isMissingTable, type Enrollment } from './data'
import type { HistoryCheckin } from './progress'

// The athlete's whole training history for /progress (ADR-015): every programme they ever
// started and every check-in, their own rows only (RLS, sql/63). Both lists are read a page of
// 1,000 at a time, ordered by a unique key last, so a long history is never cut off at the API
// limit and no row is skipped or repeated between pages. If any page fails, `complete` is false
// and the page says so instead of showing totals that are short.

export type TrainingHistory = { available: boolean; complete: boolean; enrollments: Enrollment[]; checkins: HistoryCheckin[] }

export async function fetchTrainingHistory(client: SupabaseClient, userId: string): Promise<TrainingHistory> {
  const enrollments = await readAll<Enrollment>((from, to) => client.from('training_enrollments')
    .select('*')
    .eq('athlete_id', userId)
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, to) as unknown as PromiseLike<Page<Enrollment>>)
  if (enrollments.error) {
    if (!isMissingTable(enrollments.error)) console.error(JSON.stringify({ level: 'error', event: 'training_history_failed', code: enrollments.error.code ?? null }))
    return { available: !isMissingTable(enrollments.error), complete: isMissingTable(enrollments.error), enrollments: [], checkins: [] }
  }
  if (enrollments.rows.length === 0) return { available: true, complete: true, enrollments: [], checkins: [] }
  const readSessions = (timed: boolean) => readAll<HistoryCheckin>((from, to) => client.from('training_checkins')
    .select(timed ? 'enrollment_id, session_date, seconds_trained' : 'enrollment_id, session_date')
    .eq('athlete_id', userId)
    .order('session_date', { ascending: true })
    .order('id')
    .range(from, to) as unknown as PromiseLike<Page<HistoryCheckin>>)
  let checkins = await readSessions(true)
  if (['42703', 'PGRST204'].includes(checkins.error?.code ?? '')) checkins = await readSessions(false)
  if (checkins.error) console.error(JSON.stringify({ level: 'error', event: 'training_history_failed', code: checkins.error.code ?? null }))
  return { available: true, complete: !checkins.error, enrollments: enrollments.rows, checkins: checkins.rows }
}

/** Every session the athlete ever checked in: a head count, no row is read (the home's level). */
export async function countTrainingCheckins(client: SupabaseClient, userId: string): Promise<number> {
  const { count, error } = await client.from('training_checkins').select('enrollment_id', { count: 'exact', head: true }).eq('athlete_id', userId)
  if (error) {
    if (!isMissingTable(error)) console.error(JSON.stringify({ level: 'error', event: 'training_count_failed', code: error.code ?? null }))
    return 0
  }
  return count ?? 0
}

/** How many sessions each of these athletes recorded since a day, by athlete; null when they could not be read. */
export async function countCheckinsSince(client: SupabaseClient, athleteIds: string[], since: string): Promise<Map<string, number> | null> {
  const counts = new Map(athleteIds.map(id => [id, 0]))
  if (athleteIds.length === 0) return counts
  const { rows, error } = await readAll<{ athlete_id: string }>((from, to) => client.from('training_checkins')
    .select('athlete_id').in('athlete_id', athleteIds).gte('session_date', since).order('id').range(from, to))
  if (error) {
    if (!isMissingTable(error)) console.error(JSON.stringify({ level: 'error', event: 'training_count_failed', code: error.code ?? null }))
    return null
  }
  for (const row of rows) counts.set(row.athlete_id, (counts.get(row.athlete_id) ?? 0) + 1)
  return counts
}
