import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { calculateRating, type MatchResult, type PlayerPosition } from '@/lib/rating'
import { logServerError, logServerEvent } from '@/lib/monitoring'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { parseRequestId, recordMatchResult } from '@/lib/match-result-record'
import { FIRST_MATCH_RATING, parsePlayerKey, profilePosition, toRecordedPerformance } from '@/lib/first-match-rank'
import { ACTIVE_SEASON, ACTIVE_SPORT } from '@/lib/season'
import { apiError } from '@/lib/api-error'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'match-results', limit: 20, windowSeconds: 5 * 60 }
// How long after a result the same two teams are asked about. sql/132 decides it; this is for the review step.
const REPEAT_WINDOW_MS = 3 * 60 * 60 * 1000

type PerformanceInput = {
  playerRankId?: string
  teamId?: string
  goals?: number
  assists?: number
  cleanSheet?: boolean
  mvp?: boolean
  savePercentage?: number
}

type MatchResultBody = {
  mode?: 'preview' | 'confirm'
  requestId?: string
  seenResultId?: string
  tournamentId?: string
  teamAId?: string
  teamBId?: string
  teamAScore?: number
  teamBScore?: number
  performances?: PerformanceInput[]
}

type Profile = {
  role: 'user' | 'organizer' | 'admin'
}

type Tournament = {
  id: string
  organizer_id: string
}

type Team = {
  id: string
  name: string
  tournament_id: string
  status: string
}

type PlayerRank = {
  id: string
  player_id: string | null
  player_name: string
  sport: string
  season: string
  position: PlayerPosition
  pts: number | null
}

type PlayerRating = {
  id: string
  power_rating: number
  matches_played: number
  wins: number
  draws: number
  losses: number
  goals: number
  assists: number
  clean_sheets: number
  mvps: number
}

type PreviewItem = {
  playerRankId: string
  playerName: string
  teamId: string
  result: MatchResult
  ratingBefore: number
  ratingAfter: number
  ratingChange: number
  matchChange: number
  performanceBonus: number
  confidence: 'provisional' | 'active' | 'full'
  goals: number
  assists: number
  cleanSheet: boolean
  mvp: boolean
  savePercentage: number | null
}

function toNumber(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function resultForTeam(teamScore: number, opponentScore: number): MatchResult {
  if (teamScore > opponentScore) return 'win'
  if (teamScore < opponentScore) return 'loss'
  return 'draw'
}

function averageRating(ratings: number[]) {
  if (ratings.length === 0) return 1000
  return Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length)
}

type ResultRow = { id: string; team_a_id: string; team_a_score: number; team_b_score: number; created_at: string }

// The newest confirmed result of these two teams, whichever was entered first, with the score the way
// this match is entered. sql/132 makes the decision when the result is recorded; this is what to show.
async function latestResultOf(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  match: { tournamentId: string; teamAId: string; teamBId: string },
  since?: string,
) {
  const teams = [match.teamAId, match.teamBId]
  const results = supabase
    .from('match_results')
    .select('id, team_a_id, team_a_score, team_b_score, created_at')
    .eq('tournament_id', match.tournamentId)
    .eq('status', 'confirmed')
    .in('team_a_id', teams)
    .in('team_b_id', teams)
  const { data } = await (since ? results.gte('created_at', since) : results).order('created_at', { ascending: false }).limit(1).maybeSingle()
  const row = data as ResultRow | null
  if (!row) return null
  const [scoreA, scoreB] = row.team_a_id === match.teamAId ? [row.team_a_score, row.team_b_score] : [row.team_b_score, row.team_a_score]
  return { id: row.id, at: row.created_at, scoreA, scoreB }
}

export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'บันทึกผลแข่งบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } },
    )
  }

  const supabase = await createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  }
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) {
    return NextResponse.json(
      { error: 'บันทึกผลแข่งบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่' },
      { status: 429, headers: { 'Retry-After': String(userRateLimit.retryAfterSeconds) } },
    )
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const typedProfile = profile as Profile | null
  if (typedProfile?.role !== 'organizer' && typedProfile?.role !== 'admin') {
    return NextResponse.json({ error: 'ไม่มีสิทธิ์บันทึกผลแข่ง' }, { status: 403 })
  }

  const body = (await request.json().catch(() => null)) as MatchResultBody | null
  const teamAScore = toNumber(body?.teamAScore, -1)
  const teamBScore = toNumber(body?.teamBScore, -1)
  const performances = Array.isArray(body?.performances) ? body.performances : null

  if (!body?.tournamentId || !body.teamAId || !body.teamBId || body.teamAId === body.teamBId) {
    return NextResponse.json({ error: 'กรุณาเลือกรายการแข่งและทีมให้ถูกต้อง' }, { status: 400 })
  }

  if (teamAScore < 0 || teamBScore < 0) {
    return NextResponse.json({ error: 'คะแนนทีมต้องเป็นเลข 0 ขึ้นไป' }, { status: 400 })
  }

  // An empty list is a score by itself (ADR-018). A missing one is a broken request.
  if (!performances) {
    return apiError('athleteListMissing', 400)
  }

  // The form never shows a score below the named goals, but a crafted or older client could
  // send more player goals than its team scored. Fewer is fine: own goals and goals not
  // credited to a player count toward the score only.
  const goalsFor = (teamId: string) => performances
    .filter(item => item.teamId === teamId)
    .reduce((sum, item) => sum + Math.max(0, toNumber(item.goals)), 0)
  if (goalsFor(body.teamAId) > teamAScore || goalsFor(body.teamBId) > teamBScore) {
    return apiError('playerGoalsOverScore', 400)
  }

  const { data: tournament, error: tournamentError } = await supabase
    .from('tournaments')
    .select('id, organizer_id')
    .eq('id', body.tournamentId)
    .single()

  if (tournamentError || !tournament) {
    return NextResponse.json({ error: 'ไม่พบรายการแข่งขัน' }, { status: 404 })
  }

  const typedTournament = tournament as Tournament
  const isAdmin = typedProfile?.role === 'admin'
  if (!isAdmin && typedTournament.organizer_id !== user.id) {
    return NextResponse.json({ error: 'จัดการได้เฉพาะรายการแข่งของคุณ' }, { status: 403 })
  }

  const { data: teams } = await supabase
    .from('teams')
    .select('id, name, tournament_id, status')
    .in('id', [body.teamAId, body.teamBId])

  const typedTeams = (teams ?? []) as Team[]
  const teamA = typedTeams.find(team => team.id === body.teamAId)
  const teamB = typedTeams.find(team => team.id === body.teamBId)

  if (!teamA || !teamB || teamA.tournament_id !== body.tournamentId || teamB.tournament_id !== body.tournamentId) {
    return NextResponse.json({ error: 'ทีมที่เลือกไม่อยู่ในรายการแข่งขันนี้' }, { status: 400 })
  }
  if (teamA.status !== 'confirmed' || teamB.status !== 'confirmed') {
    return apiError('teamsNotConfirmed', 400)
  }
  const match = { tournamentId: body.tournamentId, teamAId: body.teamAId, teamBId: body.teamBId }

  const playerKeys = [...new Set(performances.map(item => item.playerRankId).filter(Boolean))] as string[]
  if (playerKeys.length !== performances.length) {
    return NextResponse.json({ error: 'นักกีฬาแต่ละคนบันทึกได้หนึ่งครั้งต่อหนึ่งผลแข่ง' }, { status: 400 })
  }
  // A key is a rank row id, or new:<athlete> for a roster member whose rank row this
  // first verified match will create (T32, sql/61).
  const parsedKeys = playerKeys.map(parsePlayerKey)
  if (parsedKeys.some(key => key === null)) {
    return NextResponse.json({ error: 'ข้อมูลนักกีฬาไม่ถูกต้อง' }, { status: 400 })
  }
  const playerRankIds = parsedKeys.flatMap(key => (key?.kind === 'rank' ? [key.rankId] : []))
  const newAthleteIds = parsedKeys.flatMap(key => (key?.kind === 'new' ? [key.athleteId] : []))

  const { data: playerRanks } = playerRankIds.length > 0
    ? await supabase
      .from('player_ranks')
      .select('id, player_id, player_name, sport, season, position, pts')
      .in('id', playerRankIds)
    : { data: [] }

  const typedPlayerRanks = (playerRanks ?? []) as PlayerRank[]
  if (typedPlayerRanks.length !== playerRankIds.length) {
    // The row is there but not for this organizer: the athlete's profile is not public (sql/135).
    return apiError('athleteNotPublic', 400)
  }

  // A rank row is public, so one is created only for a public profile: the athlete (and,
  // for a minor, their guardian) agreed to be shown. Checked again in sql/61.
  const { data: newProfiles } = newAthleteIds.length > 0
    ? await supabase
      .from('athlete_profiles')
      .select('user_id, display_name, position')
      .eq('sport', ACTIVE_SPORT)
      .eq('is_public', true)
      .in('user_id', newAthleteIds)
    : { data: [] }
  const typedNewProfiles = (newProfiles ?? []) as { user_id: string; display_name: string | null; position: string | null }[]
  if (typedNewProfiles.length !== newAthleteIds.length) {
    return apiError('athleteNotPublic', 400)
  }
  const newPlayers: PlayerRank[] = typedNewProfiles.map(profile => ({
    id: `new:${profile.user_id}`,
    player_id: profile.user_id,
    player_name: profile.display_name?.trim() || 'Athlete',
    sport: ACTIVE_SPORT,
    season: ACTIVE_SEASON,
    position: profilePosition(profile.position) as PlayerPosition,
    pts: FIRST_MATCH_RATING,
  }))
  const allPlayers = [...typedPlayerRanks, ...newPlayers]

  // The UI only lists accepted roster members; repeat that check on the server
  // so a crafted request cannot record a player for a team they did not join.
  const playerByRankId = new Map(allPlayers.map(player => [player.id, player]))
  const athleteIds = allPlayers
    .map(player => player.player_id)
    .filter((playerId): playerId is string => Boolean(playerId))
  const { data: acceptedMembers } = athleteIds.length > 0
    ? await supabase
      .from('team_members')
      .select('team_id, athlete_id')
      .in('team_id', [body.teamAId, body.teamBId])
      .in('athlete_id', athleteIds)
      .eq('status', 'accepted')
    : { data: [] }
  const acceptedRoster = new Set(
    (acceptedMembers ?? []).map(member => `${member.team_id}:${member.athlete_id}`),
  )
  const outsideRoster = performances.some(performance => {
    const player = performance.playerRankId ? playerByRankId.get(performance.playerRankId) : null
    return !player?.player_id || !performance.teamId || !acceptedRoster.has(`${performance.teamId}:${player.player_id}`)
  })
  if (outsideRoster) {
    return NextResponse.json(
      { error: 'เลือกลงผลแข่งได้เฉพาะนักกีฬาที่รับคำเชิญเข้าทีมนี้แล้ว' },
      { status: 400 },
    )
  }

  // A new athlete's rating starts at the scale's starting point; nothing is written for
  // them until the confirm, where sql/61 creates the rank and rating rows with the match.
  const ratingByPlayerRank = new Map<string, PlayerRating>(newPlayers.map(player => [player.id, {
    id: '', power_rating: FIRST_MATCH_RATING, matches_played: 0, wins: 0, draws: 0, losses: 0, goals: 0, assists: 0, clean_sheets: 0, mvps: 0,
  }]))
  const ratingRows: PlayerRating[] = []
  for (const playerRank of typedPlayerRanks) {
    const sport = playerRank.sport
    const { data: existingRating } = await supabase
      .from('player_ratings')
      .select('*')
      .eq('player_rank_id', playerRank.id)
      .eq('sport', sport)
      .eq('season', playerRank.season)
      .maybeSingle()

    if (existingRating) {
      ratingRows.push(existingRating as PlayerRating)
      continue
    }

    // An admin's rank row may have no rating row. sql/132 makes it with the match; until that is on
    // Production the confirm does, and a refused insert changes nothing here. A preview writes nothing.
    // Inside the scale, as sql/132 does it: the two must agree or the confirm is refused as out of date.
    const powerRating = Math.max(0, Math.min(3000, playerRank.pts ?? 1000))
    if (body.mode === 'confirm') {
      await supabase.from('player_ratings').insert({
        player_id: playerRank.player_id, player_rank_id: playerRank.id, sport, season: playerRank.season, power_rating: powerRating,
      })
    }
    ratingRows.push({ id: '', power_rating: powerRating, matches_played: 0, wins: 0, draws: 0, losses: 0, goals: 0, assists: 0, clean_sheets: 0, mvps: 0 })
  }

  // No rating may also mean that the profile closed after the rank was read above (sql/143): ask once more, so nobody with
  // earlier matches is rated as if this were the first.
  const unrated = typedPlayerRanks.filter((_, index) => !ratingRows[index].id).map(playerRank => playerRank.id)
  if (unrated.length > 0) {
    const { data: stillShown } = await supabase.from('player_ranks').select('id').in('id', unrated)
    if (stillShown?.length !== unrated.length) return apiError('athleteNotPublic', 400)
  }

  typedPlayerRanks.forEach((playerRank, index) => ratingByPlayerRank.set(playerRank.id, ratingRows[index]))

  const teamARatings = performances
    .filter(item => item.teamId === body.teamAId && item.playerRankId)
    .map(item => ratingByPlayerRank.get(item.playerRankId!)?.power_rating ?? 1000)
  const teamBRatings = performances
    .filter(item => item.teamId === body.teamBId && item.playerRankId)
    .map(item => ratingByPlayerRank.get(item.playerRankId!)?.power_rating ?? 1000)
  const teamAAverageRating = averageRating(teamARatings)
  const teamBAverageRating = averageRating(teamBRatings)
  const preview: PreviewItem[] = []

  for (const item of performances) {
    const playerRank = allPlayers.find(rank => rank.id === item.playerRankId)
    if (!playerRank || (item.teamId !== body.teamAId && item.teamId !== body.teamBId)) {
      return NextResponse.json({ error: 'ข้อมูล performance ไม่ถูกต้อง' }, { status: 400 })
    }

    const rating = ratingByPlayerRank.get(playerRank.id)
    if (!rating) {
      return NextResponse.json({ error: 'ไม่พบ Rating record ของนักกีฬา' }, { status: 400 })
    }

    const isTeamA = item.teamId === body.teamAId
    const teamResult = isTeamA
      ? resultForTeam(teamAScore, teamBScore)
      : resultForTeam(teamBScore, teamAScore)
    const opponentRating = isTeamA ? teamBAverageRating : teamAAverageRating
    const goals = toNumber(item.goals)
    const assists = toNumber(item.assists)
    const cleanSheet = item.cleanSheet === true
    const mvp = item.mvp === true
    const ratingResult = calculateRating({
      currentRating: rating.power_rating,
      opponentRating,
      result: teamResult,
      position: playerRank.position,
      matchesPlayed: rating.matches_played,
      goals,
      assists,
      cleanSheet,
      mvp,
      savePercentage: item.savePercentage,
    })

    preview.push({
      playerRankId: playerRank.id,
      playerName: playerRank.player_name,
      teamId: item.teamId,
      result: teamResult,
      ratingBefore: rating.power_rating,
      ratingAfter: ratingResult.nextRating,
      ratingChange: ratingResult.ratingChange,
      matchChange: ratingResult.matchChange,
      performanceBonus: ratingResult.performanceBonus,
      confidence: ratingResult.confidence,
      goals,
      assists,
      cleanSheet,
      mvp,
      savePercentage: item.savePercentage ?? null,
    })
  }

  if (body.mode !== 'confirm') {
    return NextResponse.json({
      ok: true,
      mode: 'preview',
      teams: {
        a: { id: teamA.id, name: teamA.name, score: teamAScore, averageRating: teamAAverageRating },
        b: { id: teamB.id, name: teamB.name, score: teamBScore, averageRating: teamBAverageRating },
      },
      preview,
      repeat: await latestResultOf(supabase, match, new Date(Date.now() - REPEAT_WINDOW_MS).toISOString()),
    })
  }

  const payload = preview.map(item => toRecordedPerformance({
    ...item,
    opponentRating: item.teamId === body.teamAId ? teamBAverageRating : teamAAverageRating,
  }))
  // One request id per submission (minted by the form at each preview): a retried or
  // double-clicked confirm returns the first result instead of counting the match twice.
  // An older client without one still records, just without that protection.
  const requestId = parseRequestId(body.requestId) ?? randomUUID()
  const { matchResultId, error: matchResultError } = await recordMatchResult(supabase, {
    ...match,
    teamAScore,
    teamBScore,
    performances: payload,
    seenResultId: parseRequestId(body.seenResultId),
  }, requestId, { sport: ACTIVE_SPORT, season: ACTIVE_SEASON })

  // Not a failure: these two teams have a result the organizer has not been asked about, perhaps
  // recorded by someone else a moment ago. The form asks, and the same submission can go on.
  if (matchResultError?.message.includes('REPEAT_MATCH')) {
    return apiError('repeatMatch', 409, { repeat: await latestResultOf(supabase, match) })
  }

  if (matchResultError || !matchResultId) {
    logServerError({
      event: 'match_result_create_failed',
      userId: user.id,
      route: '/api/match-results',
      metadata: { tournamentId: body.tournamentId, teamAId: body.teamAId, teamBId: body.teamBId, code: matchResultError?.code },
      error: matchResultError,
    })
    if (matchResultError?.code === 'SQL132_MISSING') return apiError('scoreOnlyNotReady', 503)
    if (matchResultError?.message.includes('INVALID_TEAMS')) return apiError('teamsNotConfirmed', 400)
    if (matchResultError?.code === 'SQL61_MISSING') {
      return NextResponse.json(
        { error: 'ยังบันทึกผลของนักกีฬาที่ยังไม่มี Ranking ไม่ได้ จนกว่าจะ apply sql/61-first-match-rank-v1.sql (หรือให้แอดมินสร้าง Ranking ที่ /admin/create ก่อน)' },
        { status: 503 },
      )
    }
    if (matchResultError?.message.includes('ATHLETE_NOT_PUBLIC') || matchResultError?.message.includes('NOT_ON_ROSTER')) {
      return NextResponse.json(
        { error: 'นักกีฬาบางคนยังไม่เปิดโปรไฟล์สาธารณะ หรือไม่ได้อยู่ในทีมนี้แล้ว กรุณาโหลดหน้าใหม่แล้วคำนวณอีกครั้ง' },
        { status: 400 },
      )
    }
    const isConflict = matchResultError?.message.includes('RATING_CHANGED') || matchResultError?.code === '40001' || matchResultError?.message.includes('REQUEST_ID_TAKEN')
    return NextResponse.json(
      { error: isConflict ? 'คะแนนนักกีฬาถูกอัปเดตโดยรายการอื่น กรุณากดคำนวณใหม่แล้วบันทึกอีกครั้ง' : 'บันทึกผลแข่งไม่สำเร็จ' },
      { status: isConflict ? 409 : 400 },
    )
  }

  logServerEvent({
    event: 'match_result_confirmed',
    userId: user.id,
    route: '/api/match-results',
    metadata: { matchResultId, tournamentId: body.tournamentId, performanceCount: preview.length },
  })

  revalidateTag('public-ranking', { expire: 0 })

  return NextResponse.json({ ok: true, mode: 'confirm', matchResultId, preview })
}
