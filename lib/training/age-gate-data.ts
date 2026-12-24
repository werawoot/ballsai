import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchMyAthletePrivate } from '@/lib/athlete-private'
import { bangkokToday } from '@/lib/public-tournaments'
import { startGate } from './age-gate'

export type MyStartGate = { gate: ReturnType<typeof startGate> | 'failed'; guardianAccepted: boolean; guardianRequested: boolean }

/** The signed-in person's own gate. A failed read is its own answer: asking the birth date again could
 * replace the one already saved, and waiting for a guardian who has confirmed would be wrong. */
export async function fetchStartGate(client: SupabaseClient, userId: string): Promise<MyStartGate> {
  const [mine, links] = await Promise.all([
    fetchMyAthletePrivate(client).catch((error: { code?: string }) => ({ failed: error?.code ?? 'unknown' })),
    client.from('guardian_links').select('status').eq('athlete_id', userId).in('status', ['accepted', 'pending']),
  ])
  if ('failed' in mine || links.error) {
    console.error(JSON.stringify({ level: 'error', event: 'start_gate_failed', code: 'failed' in mine ? mine.failed : links.error?.code ?? null }))
    return { gate: 'failed', guardianAccepted: false, guardianRequested: false }
  }
  const has = (status: string) => (links.data ?? []).some(link => link.status === status)
  const guardianAccepted = has('accepted')
  return { gate: startGate({ birthDate: mine.birth_date, guardianAccepted, today: bangkokToday() }), guardianAccepted, guardianRequested: has('pending') }
}
