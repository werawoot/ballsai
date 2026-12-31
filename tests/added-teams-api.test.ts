import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

const db = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: 'u' } as { id: string } | null }))
vi.mock('@/lib/rate-limit', () => {
  const limit = async () => ({ allowed: true })
  return { checkAddressRateLimit: limit, checkUserRateLimit: limit }
})
vi.mock('@/lib/supabase-server', () => ({ createServerSupabaseClient: async () => ({ rpc: db.rpc, auth: { getUser: async () => ({ data: { user: db.user } }) } }) }))

import { DELETE, POST } from '@/app/api/tournaments/[tournamentId]/added-teams/route'

const TOURNAMENT = '11111111-1111-4111-8111-111111111111'
const TEAM = '22222222-2222-4222-8222-222222222222'
const call = (method: typeof POST, body: unknown, tournamentId = TOURNAMENT) =>
  method(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ tournamentId }) })

beforeEach(() => { db.user = { id: 'u' }; db.rpc.mockReset(); db.rpc.mockResolvedValue({ data: TEAM, error: null }) })

// ADR-018 part 2 (sql/133). Who may, and what is refused, is decided in the database.
describe('/api/tournaments/[tournamentId]/added-teams', () => {
  it('adds a team with the id the page chose, the name tidied', async () => {
    expect((await call(POST, { id: TEAM, name: '  วัดใหม่   U13 ' })).status).toBe(200)
    expect(db.rpc).toHaveBeenCalledWith('save_added_team', { p_team_id: TEAM, p_tournament_id: TOURNAMENT, p_name: 'วัดใหม่ U13' })
  })

  it('takes a team out', async () => {
    expect((await call(DELETE, { id: TEAM })).status).toBe(200)
    expect(db.rpc).toHaveBeenCalledWith('remove_added_team', { p_team_id: TEAM })
  })

  it('refuses a bad shape and a visitor without asking the database', async () => {
    expect((await call(POST, { id: 'x', name: 'Lions' })).status).toBe(400)
    expect((await call(POST, { id: TEAM, name: 'Lions' }, 'x')).status).toBe(400)
    expect((await call(DELETE, null)).status).toBe(400)
    const short = await call(POST, { id: TEAM, name: ' x ' })
    expect([short.status, (await short.json()).code]).toEqual([400, 'teamNameInvalid'])
    db.user = null
    expect((await call(POST, { id: TEAM, name: 'Lions' })).status).toBe(401)
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['PGRST202', 'Could not find the function', 503, 'addedTeamsNotReady'],
    ['23505', 'TEAM_NAME_TAKEN', 409, 'addedTeamNameTaken'],
    ['P0001', 'TOURNAMENT_FULL', 409, 'addedTeamFull'],
    ['P0001', 'TOO_MANY_TEAMS', 409, 'addedTeamLimit'],
    ['55000', 'TEAM_HAS_RESULTS', 409, 'addedTeamHasResults'],
    ['55000', 'TEAM_IN_DRAW', 409, 'addedTeamInDraw'],
    ['P0002', 'TOURNAMENT_NOT_FOUND', 404, 'teamTournamentNotFound'],
    ['42501', 'NOT_ALLOWED', 403, 'notAllowed'],
    ['XX000', 'something else', 400, 'actionFailed'],
  ])('words the refusal %s %s', async (code, message, status, wording) => {
    db.rpc.mockResolvedValue({ data: null, error: { code, message } })
    const response = await call(POST, { id: TEAM, name: 'Lions' })
    expect([response.status, (await response.json()).code]).toEqual([status, wording])
    expect(th.apiErrors).toHaveProperty(wording)
    expect(en.apiErrors).toHaveProperty(wording)
  })
})
