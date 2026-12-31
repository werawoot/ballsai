// The rules behind recording a match by taps (/dashboard/results). − and + set the score, and
// that is enough (ADR-018). Naming who played and who scored is optional: a named goal is part of
// the score, so the score never shows less than the goals with a name. Pure functions: every tap
// returns a new state, and `performances` is exactly what /api/match-results accepts.

export type Side = 'A' | 'B'
export type EntryPlayer = { id: string; teamId: string }
export type PlayerEntry = { played: boolean; goals: number; assists: number; cleanSheet: boolean; mvp: boolean }
export type EntryState = {
  teamAId: string
  teamBId: string
  players: Record<string, PlayerEntry>
  // The score as set with − and +. What shows is teamScore: more, when more goals are named.
  board: Record<Side, number>
}
export type PerformanceBody = { playerRankId: string; teamId: string; goals: number; assists: number; cleanSheet: boolean; mvp: boolean }
export type PreviewBlocker = 'teams' | 'sameTeam'

const MAX_COUNT = 99
const clamp = (value: number) => Math.min(MAX_COUNT, Math.max(0, value))
const blank = (): PlayerEntry => ({ played: false, goals: 0, assists: 0, cleanSheet: false, mvp: false })

export const emptyEntry = (teamAId = '', teamBId = ''): EntryState => ({ teamAId, teamBId, players: {}, board: { A: 0, B: 0 } })
export const entryOf = (state: EntryState, id: string): PlayerEntry => state.players[id] ?? blank()

const withPlayer = (state: EntryState, id: string, change: (entry: PlayerEntry) => PlayerEntry): EntryState => {
  const next = change(entryOf(state, id))
  // A stat means the player took part, so a goal never needs a separate "played" tap.
  const played = next.played || next.goals > 0 || next.assists > 0 || next.cleanSheet || next.mvp
  return { ...state, players: { ...state.players, [id]: { ...next, played } } }
}

// Tapping a player who is in takes them out, and what was tapped for them with them.
export const togglePlayed = (state: EntryState, id: string): EntryState => {
  const { [id]: current, ...rest } = state.players
  return current?.played ? { ...state, players: rest } : withPlayer(state, id, entry => ({ ...entry, played: true }))
}
export const addGoal = (state: EntryState, id: string, delta: number): EntryState =>
  withPlayer(state, id, entry => ({ ...entry, goals: clamp(entry.goals + delta) }))
export const addAssist = (state: EntryState, id: string, delta: number): EntryState =>
  withPlayer(state, id, entry => ({ ...entry, assists: clamp(entry.assists + delta) }))
export const toggleCleanSheet = (state: EntryState, id: string): EntryState =>
  withPlayer(state, id, entry => ({ ...entry, cleanSheet: !entry.cleanSheet }))
export const toggleMvp = (state: EntryState, id: string): EntryState =>
  withPlayer(state, id, entry => ({ ...entry, mvp: !entry.mvp }))

const teamOf = (state: EntryState, side: Side) => (side === 'A' ? state.teamAId : state.teamBId)

// How many of the team's goals have a name.
export function namedGoals(state: EntryState, players: EntryPlayer[], side: Side): number {
  const teamId = teamOf(state, side)
  return players
    .filter(player => teamId && player.teamId === teamId)
    .reduce((sum, player) => sum + entryOf(state, player.id).goals, 0)
}

export const teamScore = (state: EntryState, players: EntryPlayer[], side: Side): number =>
  Math.max(state.board[side], namedGoals(state, players, side))

export function addToScore(state: EntryState, players: EntryPlayer[], side: Side, delta: number): EntryState {
  const score = teamScore(state, players, side)
  const next = Math.max(clamp(score + delta), namedGoals(state, players, side))
  return next === score ? state : { ...state, board: { ...state.board, [side]: next } }
}

// The performances to send: players of the two teams in this match who played, once each.
export function performances(state: EntryState, players: EntryPlayer[]): PerformanceBody[] {
  return players
    .filter(player => player.teamId && (player.teamId === state.teamAId || player.teamId === state.teamBId))
    .flatMap(player => {
      const entry = entryOf(state, player.id)
      return entry.played
        ? [{ playerRankId: player.id, teamId: player.teamId, goals: entry.goals, assists: entry.assists, cleanSheet: entry.cleanSheet, mvp: entry.mvp }]
        : []
    })
}

// Why the review cannot be asked for yet, in the order the organiser meets them.
export function previewBlocker(state: EntryState): PreviewBlocker | null {
  if (!state.teamAId || !state.teamBId) return 'teams'
  return state.teamAId === state.teamBId ? 'sameTeam' : null
}
