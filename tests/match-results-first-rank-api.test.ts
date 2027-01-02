import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTIVE_SEASON } from '@/lib/season'
import th from '@/messages/th.json'

// T32: /api/match-results accepts an athlete who has no rank row yet (key new:<athlete>).
// The preview computes their rating from the starting point without writing anything;
// the confirm hands them to the database by athleteId, which creates the rank row (sql/61)
// together with the match. ADR-018: a score with no athlete is a result too.

const ORGANIZER = 'aaaaaaaa-0000-4000-8000-000000000001'
const TOURNAMENT = '11111111-1111-4111-8111-111111111111'
const TEAM_A = '22222222-2222-4222-8222-222222222222'
const TEAM_B = '33333333-3333-4333-8333-333333333333'
const RANKED = '44444444-4444-4444-8444-444444444444'
const FRESH = '55555555-5555-4555-8555-555555555555'
const PRIVATE = '66666666-6666-4666-8666-666666666666'
const STRANGER = '77777777-7777-4777-8777-777777777777'

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, inserts: [] as { table: string; row: Row }[], rpc: vi.fn() }))

vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: ORGANIZER } } }) },
    from: (table: string) => {
      let rows = [...(db.tables[table] ?? [])]
      let inserted: Row | null = null
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => { rows = rows.filter(row => row[column] === value); return chain },
        in: (column: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[column])); return chain },
        gte: (column: string, value: string) => { rows = rows.filter(row => String(row[column]) >= value); return chain },
        order: (column: string) => { rows = rows.sort((a, b) => String(b[column]).localeCompare(String(a[column]))); return chain },
        limit: (count: number) => { rows = rows.slice(0, count); return chain },
        insert: (row: Row) => { inserted = { id: 'rating-new', ...row }; db.inserts.push({ table, row }); return chain },
        single: async () => ({ data: inserted ?? rows[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      }
      return chain
    },
    rpc: db.rpc,
  }),
}))
vi.mock('@/lib/rate-limit', () => {
  const limit = () => ({ allowed: true })
  return { checkRateLimit: limit, checkAddressRateLimit: limit, checkUserRateLimit: limit }
})
vi.mock('@/lib/monitoring', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))

import { POST } from '@/app/api/match-results/route'

const send = (mode: 'preview' | 'confirm', performances: unknown, extra: Row = {}) =>
  POST(new Request('http://localhost/api/match-results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, requestId: '99999999-9999-4999-8999-999999999999', tournamentId: TOURNAMENT, teamAId: TEAM_A, teamBId: TEAM_B, teamAScore: 2, teamBScore: 1, performances, ...extra }),
  }))

beforeEach(() => {
  db.inserts = []
  db.rpc.mockReset()
  db.tables = {
    profiles: [{ id: ORGANIZER, role: 'organizer' }],
    tournaments: [{ id: TOURNAMENT, organizer_id: ORGANIZER }],
    teams: [{ id: TEAM_A, name: 'A', tournament_id: TOURNAMENT, status: 'confirmed' }, { id: TEAM_B, name: 'B', tournament_id: TOURNAMENT, status: 'confirmed' }],
    player_ranks: [{ id: 'rank-1', player_id: RANKED, player_name: 'Ranked', sport: 'football', season: ACTIVE_SEASON, position: 'GK', pts: 1200 }],
    player_ratings: [{ id: 'rating-1', player_rank_id: 'rank-1', sport: 'football', season: ACTIVE_SEASON, power_rating: 1200, matches_played: 4 }],
    team_members: [
      { team_id: TEAM_A, athlete_id: RANKED, status: 'accepted' },
      { team_id: TEAM_A, athlete_id: FRESH, status: 'accepted' },
      { team_id: TEAM_B, athlete_id: PRIVATE, status: 'accepted' },
    ],
    athlete_profiles: [
      { user_id: FRESH, display_name: 'Fresh', position: 'fw', sport: 'football', is_public: true },
      { user_id: PRIVATE, display_name: 'Hidden', position: 'MF', sport: 'football', is_public: false },
    ],
  }
})

describe('an athlete\'s first verified match', () => {
  it('previews a new athlete from the starting rating and writes nothing', async () => {
    const response = await send('preview', [
      { playerRankId: 'rank-1', teamId: TEAM_A },
      { playerRankId: `new:${FRESH}`, teamId: TEAM_A, goals: 1 },
    ])
    expect(response.status).toBe(200)
    const body = await response.json()
    const fresh = body.preview.find((item: Row) => item.playerRankId === `new:${FRESH}`)
    expect(fresh).toMatchObject({ playerName: 'Fresh', ratingBefore: 1000, teamId: TEAM_A, result: 'win' })
    expect(fresh.ratingAfter).toBeGreaterThan(1000)
    expect(db.inserts).toEqual([])
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it('refuses an athlete whose profile is not public, before any rating is computed', async () => {
    const response = await send('preview', [{ playerRankId: `new:${PRIVATE}`, teamId: TEAM_B }])
    expect(response.status).toBe(400)
    expect((await response.json()).error).toMatch(/สาธารณะ/)
  })

  it('says the same of a ranked athlete whose row is no longer there to read (sql/135)', async () => {
    db.tables.player_ranks = []
    const response = await send('preview', [{ playerRankId: 'rank-1', teamId: TEAM_A }])
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ code: 'athleteNotPublic', error: th.apiErrors.athleteNotPublic })
    expect(th.apiErrors.athleteNotPublic).toMatch(/สาธารณะ/)
  })

  it('refuses a new athlete who is not on that team\'s accepted roster', async () => {
    db.tables.athlete_profiles.push({ user_id: STRANGER, display_name: 'Stranger', position: 'MF', sport: 'football', is_public: true })
    const response = await send('preview', [{ playerRankId: `new:${STRANGER}`, teamId: TEAM_A }])
    expect(response.status).toBe(400)
  })

  it('refuses a malformed new-athlete key', async () => {
    expect((await send('preview', [{ playerRankId: 'new:not-a-uuid', teamId: TEAM_A }])).status).toBe(400)
  })

  it('confirms through record_match_result (sql/132), sending the new athlete by athleteId', async () => {
    db.rpc.mockResolvedValue({ data: 'match-1', error: null })
    const response = await send('confirm', [
      { playerRankId: 'rank-1', teamId: TEAM_A },
      { playerRankId: `new:${FRESH}`, teamId: TEAM_A, goals: 1 },
    ])
    expect(response.status).toBe(200)
    const [name, params] = db.rpc.mock.calls[0]
    expect(name).toBe('record_match_result')
    expect(params).toMatchObject({ p_sport: 'football', p_season: ACTIVE_SEASON, p_tournament_id: TOURNAMENT })
    const items = params.p_performances as Row[]
    expect(items.find(item => item.athleteId === FRESH)).toMatchObject({ teamId: TEAM_A, ratingBefore: 1000 })
    expect(items.find(item => item.athleteId === FRESH)).not.toHaveProperty('playerRankId')
    expect(items.find(item => item.playerRankId === 'rank-1')).toMatchObject({ ratingBefore: 1200 })
  })

  it('says SQL61 is missing instead of recording without the new athlete', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'not found' } })
    const response = await send('confirm', [{ playerRankId: `new:${FRESH}`, teamId: TEAM_A }])
    expect(response.status).toBe(503)
  })
})

describe('player goals against the team score', () => {
  it('refuses more player goals than the team scored, before reading anything', async () => {
    const response = await send('preview', [
      { playerRankId: 'rank-1', teamId: TEAM_A, goals: 2 },
      { playerRankId: `new:${FRESH}`, teamId: TEAM_A, goals: 1 },
    ])
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'playerGoalsOverScore' })
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it('accepts fewer player goals than the score (own goals, goals not credited)', async () => {
    const response = await send('preview', [{ playerRankId: 'rank-1', teamId: TEAM_A, goals: 1 }])
    expect(response.status).toBe(200)
  })
})

describe('a score with no athlete (ADR-018)', () => {
  const NONE: Row[] = []
  const missing = { data: null, error: { code: 'PGRST202', message: 'not found' } }

  it('can be reviewed: nobody is rated and nothing is written', async () => {
    const response = await send('preview', NONE)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ preview: [], repeat: null, teams: { a: { score: 2 }, b: { score: 1 } } })
    expect(db.inserts).toEqual([])
  })

  it('is recorded with an empty list', async () => {
    db.rpc.mockResolvedValue({ data: 'match-1', error: null })
    expect((await send('confirm', NONE)).status).toBe(200)
    expect(db.rpc.mock.calls).toHaveLength(1)
    expect(db.rpc.mock.calls[0]).toMatchObject(['record_match_result', { p_performances: [], p_team_a_score: 2, p_team_b_score: 1, p_seen_result_id: null }])
  })

  it('says it is not ready before SQL132, and results with athletes still record', async () => {
    db.rpc.mockResolvedValue(missing)
    const response = await send('confirm', NONE)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ code: 'scoreOnlyNotReady' })
    db.rpc.mockReset()
    db.rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce({ data: 'match-2', error: null })
    expect((await send('confirm', [{ playerRankId: 'rank-1', teamId: TEAM_A }])).status).toBe(200)
    expect(db.rpc.mock.calls.map(call => call[0])).toEqual(['record_match_result', 'record_match_result_once'])
  })

  it('refuses a body whose list is missing or not a list', async () => {
    for (const performances of [undefined, null, 'none', {}]) expect((await send('confirm', performances)).status).toBe(400)
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it('refuses a team the organizer has not confirmed', async () => {
    db.tables.teams[1].status = 'pending'
    const response = await send('preview', NONE)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'teamsNotConfirmed' })
  })
})

describe('the same two teams again within 3 hours', () => {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString()
  const result = (id: string, minutesAgo: number, more: Row = {}) =>
    ({ id, tournament_id: TOURNAMENT, team_a_id: TEAM_A, team_b_id: TEAM_B, team_a_score: 3, team_b_score: 0, status: 'confirmed', created_at: at(minutesAgo), ...more })

  it('shows the newest one at the review, the score turned the way this match is entered', async () => {
    db.tables.match_results = [result('old', 170), result('new', 10, { team_a_id: TEAM_B, team_b_id: TEAM_A })]
    expect((await (await send('preview', [])).json()).repeat).toMatchObject({ id: 'new', scoreA: 0, scoreB: 3 })
  })

  it('does not ask about an older one, a void one, another pair or another tournament', async () => {
    db.tables.match_results = [
      result('older', 181), result('void', 5, { status: 'void' }),
      result('pair', 5, { team_b_id: 'team-c' }), result('elsewhere', 5, { tournament_id: 'other' }),
    ]
    expect((await (await send('preview', [])).json()).repeat).toBeNull()
  })

  it('hands on which result was seen, and nothing that is not an id', async () => {
    db.rpc.mockResolvedValue({ data: 'match-1', error: null })
    await send('confirm', [], { seenResultId: '88888888-8888-4888-8888-888888888888' })
    await send('confirm', [], { seenResultId: true })
    expect(db.rpc.mock.calls.map(call => call[1].p_seen_result_id)).toEqual(['88888888-8888-4888-8888-888888888888', null])
  })

  it('asks when someone else recorded it in between: 409 with that result', async () => {
    db.tables.match_results = [result('theirs', 0)]
    db.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'REPEAT_MATCH' } })
    const response = await send('confirm', [])
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 'repeatMatch', repeat: { id: 'theirs', scoreA: 3, scoreB: 0 } })
  })
})

describe('an athlete whose rank has no rating row yet', () => {
  it('is rated from the rank in the preview, which writes nothing', async () => {
    db.tables.player_ratings = []
    const response = await send('preview', [{ playerRankId: 'rank-1', teamId: TEAM_A }])
    expect((await response.json()).preview[0]).toMatchObject({ ratingBefore: 1200 })
    expect(db.inserts).toEqual([])
  })

  it('is not guessed when the profile closes between the two reads (sql/143)', async () => {
    const ranks = db.tables.player_ranks
    db.tables.player_ratings = []
    let reads = 0
    Object.defineProperty(db.tables, 'player_ranks', { get: () => (reads++ === 0 ? ranks : []) })
    const response = await send('confirm', [{ playerRankId: 'rank-1', teamId: TEAM_A }])
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'athleteNotPublic' })
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it('starts at the top of the scale when the rank is above it, as sql/132 does', async () => {
    db.tables.player_ratings = []
    db.tables.player_ranks[0].pts = 9000
    expect((await (await send('preview', [{ playerRankId: 'rank-1', teamId: TEAM_A }])).json()).preview[0]).toMatchObject({ ratingBefore: 3000 })
  })
})
