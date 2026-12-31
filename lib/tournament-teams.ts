import type { SupabaseClient } from '@supabase/supabase-js'

// The teams of one tournament as its organizer manages them (/dashboard/tournaments/[id]/teams): those that
// hold a place, newest first, so a team just added is on top. Read one page at a time.
// `added`: the organizer added it by name (sql/133), so it has no coach and no athletes.
export const TOURNAMENT_TEAMS_PAGE_SIZE = 30
export type TournamentTeam = { id: string; name: string; status: 'pending' | 'confirmed'; added: boolean }

export async function fetchTournamentTeams(client: SupabaseClient, tournamentId: string, page: number) {
  const from = (page - 1) * TOURNAMENT_TEAMS_PAGE_SIZE
  const count = (statuses: string[]) => client.from('teams').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId).in('status', statuses)
  const [entered, confirmed, list] = await Promise.all([
    count(['pending', 'confirmed']),
    count(['confirmed']),
    client.from('teams').select('id, name, status, created_by').eq('tournament_id', tournamentId).in('status', ['pending', 'confirmed'])
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(from, from + TOURNAMENT_TEAMS_PAGE_SIZE),
  ])
  for (const result of [entered, confirmed, list]) if (result.error) throw result.error
  const rows = (list.data ?? []) as { id: string; name: string; status: TournamentTeam['status']; created_by: string | null }[]
  return {
    entered: entered.count ?? 0,
    confirmed: confirmed.count ?? 0,
    teams: rows.slice(0, TOURNAMENT_TEAMS_PAGE_SIZE).map(({ created_by, ...team }): TournamentTeam => ({ ...team, added: created_by === null })),
    hasNext: rows.length > TOURNAMENT_TEAMS_PAGE_SIZE,
  }
}
