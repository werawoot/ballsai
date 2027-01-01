import type { SupabaseClient } from '@supabase/supabase-js'
import { readAll } from '@/lib/read-all'
import { pickTeamPayments } from '@/lib/team-approval'

// /dashboard shows an organizer's own tournaments and the teams waiting for approval.
// Both are read one page at a time and every request names at most one page of ids, so
// the page costs the same for an organizer with three tournaments as for one with three
// hundred. The totals at the top are database counts, not rows loaded to be counted.
export const DASHBOARD_PAGE_SIZE = 10

export type DashboardTournament = Record<string, unknown> & {
  id: string
  name: string
  location: string | null
  start_date: string
  end_date?: string | null
  max_teams?: number | null
  fee: number
  status: string
  fixtures_published_at?: string | null
}
export type DashboardPendingTeam = Record<string, unknown> & {
  id: string
  name: string
  members: string | null
  tournament_id: string
  tournaments: { name: string; fee?: number | null } | null
}
export type DashboardPayment = Record<string, unknown> & { id: string; team_id: string; amount: number | null; status: string; slip_url: string | null; rejection_reason?: string | null; created_at?: string }

/** How many teams a tournament has. entered: those that hold a place, as the submit function counts them against max_teams (sql/99). */
export type TeamCounts = { total: number; pending: number; entered: number }

/** The one thing a tournament waits for, in the order an organizer does the work (owner, 1 Jan 2027: one main button).
 *  null: nothing of its own. The teams waiting for an answer come first on the page, or it is over without two teams. */
export type TournamentStep = 'open' | 'teams' | 'fixtures' | 'results'
export function tournamentStep(tournament: Pick<DashboardTournament, 'status' | 'start_date' | 'end_date' | 'fixtures_published_at'>, teams: TeamCounts, today: string): TournamentStep | null {
  if (tournament.status === 'draft') return 'open'
  // One team has nobody to play.
  if (teams.entered - teams.pending < 2) return teams.pending > 0 || (tournament.end_date || tournament.start_date) < today ? null : 'teams'
  return tournament.fixtures_published_at || tournament.start_date <= today ? 'results' : 'fixtures'
}

type Options = { organizerId: string; tournamentsPage: number; pendingPage: number }

const range = (page: number) => [(page - 1) * DASHBOARD_PAGE_SIZE, page * DASHBOARD_PAGE_SIZE] as const

export async function fetchOrganizerDashboard(client: SupabaseClient, { organizerId, tournamentsPage, pendingPage }: Options) {
  // Teams are the organizer's through their tournament; the inner join filters in the
  // database instead of shipping a list of every tournament id.
  const organizerTeams = (columns: string, options?: { count: 'exact'; head: true }) =>
    client.from('teams').select(`${columns}, tournaments!inner(name, organizer_id, fee)`, options).eq('tournaments.organizer_id', organizerId)

  const [tournamentCount, pendingCount, confirmedCount, tournamentRows, pendingRows] = await Promise.all([
    client.from('tournaments').select('id', { count: 'exact', head: true }).eq('organizer_id', organizerId),
    organizerTeams('id', { count: 'exact', head: true }).eq('status', 'pending'),
    organizerTeams('id', { count: 'exact', head: true }).eq('status', 'confirmed'),
    client.from('tournaments').select('*').eq('organizer_id', organizerId)
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(...range(tournamentsPage)),
    organizerTeams('*').eq('status', 'pending')
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(...range(pendingPage)),
  ])
  for (const result of [tournamentCount, pendingCount, confirmedCount, tournamentRows, pendingRows]) if (result.error) throw result.error

  // One row more than a page was read to tell whether a next page exists.
  const allTournaments = (tournamentRows.data ?? []) as DashboardTournament[]
  const tournaments = allTournaments.slice(0, DASHBOARD_PAGE_SIZE)
  const allPending = (pendingRows.data ?? []) as unknown as DashboardPendingTeam[]
  const pendingTeams = allPending.slice(0, DASHBOARD_PAGE_SIZE)

  const [teamRows, paymentRows] = await Promise.all([
    tournaments.length
      ? readAll<{ tournament_id: string; status: string }>((from, to) => client.from('teams').select('tournament_id, status')
        .in('tournament_id', tournaments.map(item => item.id)).order('id').range(from, to))
      : { rows: [], error: null },
    // Open payments: at most one per team (payments_one_open_payment_per_team_idx, sql/105).
    pendingTeams.length
      ? client.from('payments').select('*').in('team_id', pendingTeams.map(item => item.id)).neq('status', 'rejected')
      : Promise.resolve({ data: [], error: null }),
  ])
  if (teamRows.error) throw teamRows.error
  if (paymentRows.error) throw paymentRows.error

  // A team with no open payment shows its latest rejected one (with the reason). Rejected rows stay
  // as evidence, so each team's is read alone, newest first, one row: at most a page of small reads.
  const openTeams = new Set(((paymentRows.data ?? []) as DashboardPayment[]).map(payment => payment.team_id))
  const lastRejected = await Promise.all(pendingTeams.filter(item => !openTeams.has(item.id)).map(item =>
    client.from('payments').select('*').eq('team_id', item.id).eq('status', 'rejected')
      .order('created_at', { ascending: false }).limit(1)))
  for (const result of lastRejected) if (result.error) throw result.error

  const teamCounts: Record<string, TeamCounts> = {}
  for (const item of tournaments) teamCounts[item.id] = { total: 0, pending: 0, entered: 0 }
  for (const row of teamRows.rows) {
    const counts = teamCounts[row.tournament_id]
    if (!counts) continue
    counts.total += 1
    if (row.status === 'pending') counts.pending += 1
    if (row.status === 'pending' || row.status === 'confirmed') counts.entered += 1
  }
  // A team may have rejected payments before its open one (sql/105); show the open one.
  const paymentsByTeam = pickTeamPayments([...(paymentRows.data ?? []), ...lastRejected.flatMap(result => result.data ?? [])] as DashboardPayment[])

  return {
    stats: { tournaments: tournamentCount.count ?? 0, pending: pendingCount.count ?? 0, confirmed: confirmedCount.count ?? 0 },
    tournaments,
    tournamentsHasNext: allTournaments.length > DASHBOARD_PAGE_SIZE,
    teamCounts,
    pendingTeams,
    pendingHasNext: allPending.length > DASHBOARD_PAGE_SIZE,
    paymentsByTeam,
  }
}
