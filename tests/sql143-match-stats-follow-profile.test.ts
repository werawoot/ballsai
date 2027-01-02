import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// An athlete's match numbers are read by whoever may read the rank row (sql/143). Who that is, is tried on Postgres
// (sql/checks/143-sandbox-test.mjs); here is what ties the file to the pages that read them.
const code = readFileSync('sql/143-match-stats-follow-profile-v1.sql', 'utf8').replace(/--[^\n]*/g, '')
const policies = code.match(/create policy[\s\S]*?;/g)!

describe('sql/143', () => {
  it('leaves no rule open to everyone', () => {
    expect(policies.length).toBe(8)
    for (const policy of policies) {
      expect(policy).toContain('for select to ')
      expect(policy).not.toMatch(/using \(true\)/)
    }
  })

  it('asks the rank row, so sql/135 stays the one place that decides', () => {
    expect(policies.filter(policy => policy.includes('public.player_ranks r'))).toHaveLength(6)
    expect(code).not.toMatch(/profile_private|hidden_by_admin/)
  })

  it('keeps what the team page of a coach reads of a closed profile', () => {
    const page = readFileSync('app/team-members/[teamId]/page.tsx', 'utf8')
    expect(page).toContain("from('match_player_performances').select('player_rank_id, goals, assists, mvp')")
    expect(page).toContain("from('player_ratings').select('player_rank_id, player_id')")
    expect(policies.filter(policy => policy.includes('is_team_staff')).map(policy => policy.match(/on public\.(\w+)/)![1]).sort())
      .toEqual(['match_player_performances', 'player_ratings'])
  })
})
