import { describe, expect, it } from 'vitest'
import {
  addAssist, addGoal, addToScore, emptyEntry, namedGoals, performances, previewBlocker,
  teamScore, toggleCleanSheet, toggleMvp, togglePlayed, type EntryPlayer,
} from '@/lib/match-entry'

// The match-result form records a match by taps: − and + set the score, and that is enough
// (ADR-018). Naming who scored is optional, and a named goal is part of the score. These are the rules behind those taps, kept apart
// from the screen so the payload that reaches /api/match-results is proven, not assumed.
const players: EntryPlayer[] = [
  { id: 'a1', teamId: 'A' }, { id: 'a2', teamId: 'A' }, { id: 'a3', teamId: 'A' },
  { id: 'b1', teamId: 'B' }, { id: 'b2', teamId: 'B' },
]
const start = () => emptyEntry('A', 'B')

const scores = (state: ReturnType<typeof start>) => [teamScore(state, players, 'A'), teamScore(state, players, 'B')]
const plus = (state: ReturnType<typeof start>, side: 'A' | 'B', times = 1) =>
  Array.from({ length: times }).reduce<ReturnType<typeof start>>(next => addToScore(next, players, side, 1), state)

describe('the score', () => {
  it('starts at 0 – 0', () => {
    expect(scores(start())).toEqual([0, 0])
  })

  it('is set with + and −, with no athlete named', () => {
    const state = plus(plus(start(), 'A', 3), 'B')
    expect(scores(state)).toEqual([3, 1])
    expect(scores(addToScore(state, players, 'A', -1))).toEqual([2, 1])
    expect(performances(state, players)).toEqual([])
  })

  it('stays the same when a goal already on it gets a name', () => {
    expect(scores(addGoal(plus(start(), 'A', 3), 'a1', 1))).toEqual([3, 0])
  })

  it('rises when more goals are named than it shows', () => {
    let state = addGoal(addGoal(start(), 'a1', 1), 'a2', 1)
    expect(scores(state)).toEqual([2, 0])
    state = plus(state, 'A')
    expect(scores(state)).toEqual([3, 0])
    expect(namedGoals(state, players, 'A')).toBe(2)
  })

  it('goes back when a goal is named by mistake and taken off again', () => {
    expect(scores(addGoal(addGoal(start(), 'a1', 1), 'a1', -1))).toEqual([0, 0])
  })

  it('cannot go below the goals that have a name, nor below 0', () => {
    const state = addToScore(addToScore(addGoal(start(), 'a1', 2), players, 'A', -1), players, 'B', -1)
    expect(scores(state)).toEqual([2, 0])
  })

  it('takes one tap of + back with one tap of −, whatever was named in between', () => {
    const named = addGoal(addGoal(plus(start(), 'A'), 'a1', 1), 'a1', 1)
    expect(scores(addToScore(addToScore(named, players, 'A', 1), players, 'A', -1))).toEqual([2, 0])
  })

  it('ignores a goal scored by someone on neither team', () => {
    expect(scores(addGoal(start(), 'zz', 1))).toEqual([0, 0])
  })
})

describe('who played', () => {
  it('records no one until a player is tapped', () => {
    expect(performances(start(), players)).toEqual([])
  })

  it('counts a player who played without a stat once they are tapped in', () => {
    expect(performances(togglePlayed(start(), 'a2'), players)).toEqual([
      { playerRankId: 'a2', teamId: 'A', goals: 0, assists: 0, cleanSheet: false, mvp: false },
    ])
  })

  it('counts a player the moment they get a goal, assist, clean sheet or MVP', () => {
    for (const make of [
      (state: ReturnType<typeof start>) => addGoal(state, 'a1', 1),
      (state: ReturnType<typeof start>) => addAssist(state, 'a1', 1),
      (state: ReturnType<typeof start>) => toggleCleanSheet(state, 'a1'),
      (state: ReturnType<typeof start>) => toggleMvp(state, 'a1'),
    ]) {
      expect(performances(make(start()), players).map(item => item.playerRankId)).toEqual(['a1'])
    }
  })

  it('taking a player out clears what had been tapped for them', () => {
    const state = togglePlayed(toggleMvp(addGoal(start(), 'a1', 2), 'a1'), 'a1')
    expect(performances(state, players)).toEqual([])
    expect(teamScore(state, players, 'A')).toBe(0)
  })

  it('sends each player once, with their own team and stats', () => {
    let state = addGoal(start(), 'a1', 2)
    state = toggleMvp(addAssist(state, 'b1', 1), 'a1')
    const sent = performances(state, players)
    expect(sent).toEqual([
      { playerRankId: 'a1', teamId: 'A', goals: 2, assists: 0, cleanSheet: false, mvp: true },
      { playerRankId: 'b1', teamId: 'B', goals: 0, assists: 1, cleanSheet: false, mvp: false },
    ])
    expect(new Set(sent.map(item => item.playerRankId)).size).toBe(sent.length)
  })

  it('leaves out anyone from a team that is not in this match', () => {
    const state = addGoal(emptyEntry('A', 'C'), 'b1', 1)
    expect(performances(state, players)).toEqual([])
  })
})

describe('what stops the preview, and why', () => {
  it('asks for two teams first', () => {
    expect(previewBlocker(emptyEntry('', ''))).toBe('teams')
    expect(previewBlocker(emptyEntry('A', ''))).toBe('teams')
  })

  it('refuses the same team twice', () => {
    expect(previewBlocker(emptyEntry('A', 'A'))).toBe('sameTeam')
  })

  it('needs nothing else: a score with no athlete can be reviewed', () => {
    expect(previewBlocker(start())).toBeNull()
  })
})
