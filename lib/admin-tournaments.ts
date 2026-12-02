// /admin/tournaments (sql/116). Small rules the page needs; the database holds the data rules.

const DAY_MS = 86_400_000

export type TournamentFilter = 'open' | 'closed' | 'all'

export function tournamentFilter(raw: string | undefined): TournamentFilter {
  return raw === 'open' || raw === 'closed' ? raw : 'all'
}

export function waitedDays(since: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS))
}

// A rejected slip still needs a new one when its team is still pending and has no slip that is not
// rejected (SQL105: one open slip per team). Newest rejection first in; one row per team out.
export function owingSlip<T extends { team_id: string; teamStatus: string | null }>(rejected: T[], teamsWithOpenSlip: Set<string>): T[] {
  const seen = new Set<string>()
  return rejected.filter(row => {
    if (seen.has(row.team_id)) return false
    seen.add(row.team_id)
    return row.teamStatus === 'pending' && !teamsWithOpenSlip.has(row.team_id)
  })
}
