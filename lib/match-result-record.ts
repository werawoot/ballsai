import type { SupabaseClient } from '@supabase/supabase-js'

// Records a confirmed match result exactly once per submission. The form mints a request id for
// each preview and sends it with the confirm; a repeated id returns the first result (sql/60).
// record_match_result (sql/132) also takes a score with no athlete, and stops with REPEAT_MATCH
// when the same two teams have a result in the last 3 hours that the caller has not seen.

type Failure = { code?: string; message: string } | null
export type RecordArgs = {
  tournamentId: string
  teamAId: string
  teamBId: string
  teamAScore: number
  teamBScore: number
  performances: unknown[]
  // The earlier result of these teams the organizer was shown and said is another match.
  seenResultId?: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function parseRequestId(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null
}

// PostgREST answers PGRST202 for a function it does not know; Postgres itself 42883.
const isMissingFunction = (error: Failure) => error?.code === 'PGRST202' || error?.code === '42883'

const hasNewAthlete = (performances: unknown[]) =>
  performances.some(item => Boolean(item && typeof item === 'object' && 'athleteId' in item))

export async function recordMatchResult(
  client: SupabaseClient,
  args: RecordArgs,
  requestId: string,
  season: { sport: string; season: string },
): Promise<{ matchResultId: string | null; error: Failure }> {
  const params = {
    p_tournament_id: args.tournamentId,
    p_team_a_id: args.teamAId,
    p_team_b_id: args.teamBId,
    p_team_a_score: args.teamAScore,
    p_team_b_score: args.teamBScore,
    p_performances: args.performances,
  }
  const ranked = { p_sport: season.sport, p_season: season.season }
  const recorded = await client.rpc('record_match_result', { p_request_id: requestId, ...params, ...ranked, p_seen_result_id: args.seenResultId ?? null })
  if (!isMissingFunction(recorded.error)) return { matchResultId: (recorded.data as string | null) ?? null, error: recorded.error as Failure }

  // Before SQL132. Delete the rest once it is applied on Production.
  if (args.performances.length === 0) return { matchResultId: null, error: { code: 'SQL132_MISSING', message: 'record_match_result is not applied' } }
  // T32: an athlete with no rank row yet gets one with this match (sql/61). Nothing else
  // can create it, so before SQL61 such a match is refused, never recorded without them.
  if (hasNewAthlete(args.performances)) {
    const first = await client.rpc('record_match_result_first_rank', { p_request_id: requestId, ...params, ...ranked })
    if (isMissingFunction(first.error)) return { matchResultId: null, error: { code: 'SQL61_MISSING', message: 'record_match_result_first_rank is not applied' } }
    return { matchResultId: (first.data as string | null) ?? null, error: first.error as Failure }
  }
  const once = await client.rpc('record_match_result_once', { p_request_id: requestId, ...params })
  return { matchResultId: (once.data as string | null) ?? null, error: once.error as Failure }
}
