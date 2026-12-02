import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { owingSlip, tournamentFilter, waitedDays } from '@/lib/admin-tournaments'

// /admin/tournaments (owner, 2 Dec 2026, part 3: "ภาพรวมทัวร์นาเมนต์และสลิป"): the slips that have
// waited longest for an organizer, the rejected slips no one has sent again, and every tournament a
// page at a time with its teams and slips counted (admin_tournament_counts, sql/116).

describe('which rejected slips still need a new one', () => {
  const rejected = (team: string, teamStatus = 'pending') => ({ id: `p-${team}`, team_id: team, teamStatus })
  it('keeps a pending team with no open slip, drops one that sent a new slip or is no longer pending', () => {
    const open = new Set(['t2'])
    expect(owingSlip([rejected('t1'), rejected('t2'), rejected('t3', 'confirmed')], open).map(row => row.team_id)).toEqual(['t1'])
  })
  it('shows a team once when it has two rejected slips', () => {
    expect(owingSlip([rejected('t1'), { id: 'p-older', team_id: 't1', teamStatus: 'pending' }], new Set()).map(row => row.id)).toEqual(['p-t1'])
  })
})

describe('the tournament filter', () => {
  it('takes open or closed, and everything else is all', () => {
    expect(tournamentFilter('open')).toBe('open')
    expect(tournamentFilter('closed')).toBe('closed')
    expect(tournamentFilter('x')).toBe('all')
    expect(tournamentFilter(undefined)).toBe('all')
  })
})

describe('how long a slip has waited', () => {
  it('counts whole days', () => {
    expect(waitedDays('2026-11-30T00:00:00Z', new Date('2026-12-02T12:00:00Z'))).toBe(2)
  })
})

describe('the page', () => {
  const page = readFileSync('app/admin/tournaments/page.tsx', 'utf8')
  it('counts a page of tournaments in one call, not one per tournament', () => {
    expect(page).toContain("rpc('admin_tournament_counts'")
  })
  it('reads the slip queues oldest first and every list one page at a time', () => {
    expect(page).toMatch(/eq\('status', 'pending'\)[\s\S]*order\('created_at', \{ ascending: true \}\)/)
    expect(page.match(/<Pagination /g)?.length).toBe(3)
  })
  it('is in the admin menu and linked from the Command Center', () => {
    expect(readFileSync('app/admin/_components/AdminNavigation.tsx', 'utf8')).toContain("href: '/admin/tournaments'")
    expect(readFileSync('app/admin/operations/page.tsx', 'utf8')).toContain('href="/admin/tournaments"')
  })
  it.each(['title', 'waitingTitle', 'rejectedTitle', 'allTitle', 'countsNotReady'])('%s has Thai and English text', key => {
    expect((th.adminTournaments as unknown as Record<string, string>)[key]).toBeTruthy()
    expect((en.adminTournaments as unknown as Record<string, string>)[key]).toBeTruthy()
  })
})
