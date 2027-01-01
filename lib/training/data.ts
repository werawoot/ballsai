import type { SupabaseClient } from '@supabase/supabase-js'

// The signed-in athlete's training rows (sql/63). Every read is the athlete's own (RLS),
// ordered pages for long histories. Before SQL63 is applied the tables do not exist: the pages
// then say training is not switched on, instead of failing.

/** `updated_at` is when the status last changed (sql/63 stamps it). `days_from` and `kept_dates` are there once sql/130 is
 * applied: the rows are read whole, so nothing fails before it, and planOf (./schedule) reads them. */
export type Enrollment = { id: string; program_id: string; weekdays: number[]; start_date: string; status: string; updated_at?: string; days_from?: string | null; kept_dates?: string[] }
export type MyTraining = { seconds?: Record<string, Record<string, number>>; efforts?: Record<string, Record<string, number>>; available: boolean; enrollments: Enrollment[]; checkins: Record<string, string[]> }

// PostgREST answers PGRST205 for a table it does not know; Postgres itself 42P01.
export const isMissingTable = (error: { code?: string } | null) => error?.code === 'PGRST205' || error?.code === '42P01'

export async function fetchMyTraining(client: SupabaseClient, userId: string, known?: MyTraining): Promise<MyTraining> {
  if (known) return withCheckins(client, userId, known.enrollments, known)
  const { data, error } = await client.from('training_enrollments')
    .select('*')
    .eq('athlete_id', userId).eq('status', 'active')
    .order('created_at', { ascending: false })
  if (error) {
    if (!isMissingTable(error)) console.error(JSON.stringify({ level: 'error', event: 'training_enrollments_failed', code: error.code ?? null }))
    // Not "no programme": the pages say training cannot be shown, as for a failed read of the sessions below.
    return { available: false, enrollments: [], checkins: {} }
  }
  const enrollments = (data ?? []) as Enrollment[]
  return withCheckins(client, userId, enrollments)
}

async function withCheckins(client: SupabaseClient, userId: string, enrollments: Enrollment[], known?: MyTraining): Promise<MyTraining> {
  if (!enrollments.length && known) return known
  if (enrollments.length === 0) return { available: true, enrollments, checkins: {} }
  const since = enrollments.map(item => item.start_date).sort()[0]
  const ids = enrollments.map(item => item.id)
  const size = 1000
  const seconds: NonNullable<MyTraining['seconds']> = {}
  const efforts: NonNullable<MyTraining['efforts']> = {}
  const checkins: Record<string, string[]> = {}
  let timed = true
  for (let start = 0; ; start += size) {
    const load = () => client.from('training_checkins')
      .select(timed ? 'enrollment_id, session_date, seconds_trained, effort' : 'enrollment_id, session_date')
      .eq('athlete_id', userId).in('enrollment_id', ids).gte('session_date', since)
      .order('session_date').order('id').range(start, start + size - 1)
    let result = await load()
    if (start === 0 && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
      if (known) return known
      timed = false
      result = await load()
    }
    if (result.error) return known ?? { available: false, enrollments: [], checkins: {} }
    const rows = (result.data ?? []) as unknown as { enrollment_id: string; session_date: string; seconds_trained?: number | null; effort?: number | null }[]
    for (const row of rows) {
      (checkins[row.enrollment_id] ??= []).push(row.session_date)
      if (row.seconds_trained != null) (seconds[row.enrollment_id] ??= {})[row.session_date] = row.seconds_trained
      if (row.effort != null) (efforts[row.enrollment_id] ??= {})[row.session_date] = row.effort
    }
    if (rows.length < size) break
  }
  return { available: true, enrollments, checkins, ...(Object.keys(seconds).length ? { seconds } : {}), ...(Object.keys(efforts).length ? { efforts } : {}) }
}

/** The enrolments trained on a day, those that no longer run too: fetchMyTraining leaves them out. None when the
 * read fails: the next programme then starts today, as it would for anyone. */
export async function fetchTrainedOn(client: SupabaseClient, userId: string, day: string): Promise<string[]> {
  const { data, error } = await client.from('training_checkins').select('enrollment_id').eq('athlete_id', userId).eq('session_date', day)
  if (error && !isMissingTable(error)) console.error(JSON.stringify({ level: 'error', event: 'trained_on_failed', code: error.code ?? null }))
  return (data ?? []).map(row => row.enrollment_id as string)
}

/** How hard the last session before today felt (SQL123); null when there was none or no answer. */
export function lastEffort(training: MyTraining, enrollmentId: string, today: string): number | null {
  const last = (training.checkins[enrollmentId] ?? []).filter(day => day < today).sort().at(-1)
  return last ? training.efforts?.[enrollmentId]?.[last] ?? null : null
}
