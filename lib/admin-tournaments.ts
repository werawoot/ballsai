// /admin/tournaments (sql/116, sql/117). The database pages and filters the queues; this words the
// small rules the page needs.

const DAY_MS = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type TournamentFilter = 'open' | 'closed' | 'all'
export type StuckKind = 'no_slip' | 'waiting' | 'rejected'
export const STUCK_KINDS: readonly StuckKind[] = ['no_slip', 'waiting', 'rejected']

// A row that has waited this many days or more is marked late. A choice of the page, not a rule of
// the system: the owner can change it here.
export const LATE_DAYS = 3

export type StuckRow = {
  team_id: string
  team_name: string | null
  tournament_id: string | null
  tournament_name: string | null
  organizer_name: string | null
  coach_name: string | null
  since: string
  amount: number | null
  rejection_reason: string | null
}

export function tournamentFilter(raw: string | undefined): TournamentFilter {
  return raw === 'open' || raw === 'closed' ? raw : 'all'
}

export function waitedDays(since: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS))
}

// The keyset of a queue page in the URL: "<since ISO>~<team id>". Anything else is the first page.
export function parseCursor(raw: string | undefined): { at: string; id: string } | null {
  if (!raw) return null
  const [at, id] = raw.split('~')
  return at && id && UUID.test(id) && !Number.isNaN(Date.parse(at)) ? { at: new Date(at).toISOString(), id } : null
}

export function cursorOf(row: Pick<StuckRow, 'since' | 'team_id'>): string {
  return `${new Date(row.since).toISOString()}~${row.team_id}`
}
