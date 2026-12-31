import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { apiError, type ApiErrorCode } from '@/lib/api-error'
import { cleanTeamName } from '@/lib/own-team'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
// An organizer types a whole tournament's teams one after the other.
const RATE_LIMIT = { scope: 'added-teams', limit: 90, windowSeconds: 5 * 60 }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

// The database's refusals (sql/133), each worded for the organizer who hit it.
const REFUSALS: [string, ApiErrorCode, number][] = [
  ['INVALID_TEAM_NAME', 'teamNameInvalid', 400],
  ['TEAM_NAME_TAKEN', 'addedTeamNameTaken', 409],
  ['TOURNAMENT_FULL', 'addedTeamFull', 409],
  ['TOO_MANY_TEAMS', 'addedTeamLimit', 409],
  ['TOURNAMENT_NOT_FOUND', 'teamTournamentNotFound', 404],
  ['TEAM_HAS_RESULTS', 'addedTeamHasResults', 409],
  ['TEAM_IN_DRAW', 'addedTeamInDraw', 409],
]

type Params = { params: Promise<{ tournamentId: string }> }
type Body = { id?: unknown; name?: unknown } | null

// The teams an organizer adds by name (ADR-018 part 2). Each call is one guarded function; who may is
// decided there. POST adds a team, or corrects the name of one added before: the page chooses the id, so
// a request sent twice is one team. DELETE takes one out while no fixture or result names it.
async function run(request: Request, props: Params, call: (tournamentId: string, body: Body) => { rpc: string; args: Record<string, string> } | ApiErrorCode) {
  const { tournamentId } = await props.params
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return apiError('signInFirst', 401)
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const asked = isId(tournamentId) ? call(tournamentId, await request.json().catch(() => null) as Body) : 'requestInvalid'
  if (typeof asked === 'string') return apiError(asked, 400)
  const { error } = await db.rpc(asked.rpc, asked.args)
  if (!error) return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  if (error.code === 'PGRST202' || error.code === '42883') return apiError('addedTeamsNotReady', 503)
  const refusal = REFUSALS.find(([message]) => error.message?.includes(message))
  if (refusal) return apiError(refusal[1], refusal[2])
  if (error.code === '42501') return apiError('notAllowed', 403)
  return apiError('actionFailed', 400)
}

export async function POST(request: Request, props: Params) {
  return run(request, props, (tournamentId, body) => {
    if (!isId(body?.id)) return 'requestInvalid'
    const name = cleanTeamName(body.name)
    return name ? { rpc: 'save_added_team', args: { p_team_id: body.id, p_tournament_id: tournamentId, p_name: name } } : 'teamNameInvalid'
  })
}

export async function DELETE(request: Request, props: Params) {
  return run(request, props, (_tournamentId, body) => isId(body?.id) ? { rpc: 'remove_added_team', args: { p_team_id: body.id } } : 'requestInvalid')
}
