import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { LATE_DAYS, STUCK_KINDS, cursorOf, parseCursor, tournamentFilter, waitedDays } from '@/lib/admin-tournaments'

// /admin/tournaments (owner, 2 Dec 2026, part 3: "ทีมที่รอสลิปนานเกิน X วัน สลิปที่ถูกปฏิเสธ เพื่อช่วย
// ผู้จัดที่ติดขัด"). Review of the first version: a team that never sent a slip was missing, and the
// rejected list was filtered after paging. The three queues are now paged in the database
// (admin_stuck_teams, sql/117) and the tournaments counted in one call (admin_tournament_counts).

describe('the queues', () => {
  it('are registered-with-no-slip, waiting-for-the-organizer and rejected-not-resent', () => {
    expect(STUCK_KINDS).toEqual(['no_slip', 'waiting', 'rejected'])
  })
  it('page on (since, team id), and a broken cursor is the first page', () => {
    const row = { since: '2026-11-30T03:00:00+00:00', team_id: '00000000-0000-4000-8000-000000000201' }
    expect(parseCursor(cursorOf(row))).toEqual({ at: '2026-11-30T03:00:00.000Z', id: row.team_id })
    for (const raw of [undefined, '', 'x~y', '2026-11-30~not-a-uuid', 'nonsense~00000000-0000-4000-8000-000000000201']) expect(parseCursor(raw)).toBeNull()
  })
  it('mark a row late after LATE_DAYS', () => {
    expect(LATE_DAYS).toBe(3)
    expect(waitedDays('2026-11-29T00:00:00Z', new Date('2026-12-02T12:00:00Z'))).toBe(3)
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

describe('the page', () => {
  const page = readFileSync('app/admin/tournaments/page.tsx', 'utf8')
  it('reads each queue from the database, paged there, and counts a page of tournaments in one call', () => {
    expect(page).toContain("rpc('admin_stuck_teams'")
    expect(page).toContain("rpc('admin_tournament_counts'")
    // The one payments read: the waiting slip id of the teams already on the waiting page (sql/118,
    // 3 Dec 2026), never a scan that filters a queue in the app.
    expect(page.match(/from\('payments'\)/g)?.length ?? 0).toBe(1)
    expect(page).toContain(".from('payments').select('id, team_id').in('team_id', waitingTeams).eq('status', 'pending')")
  })
  it('orders tournaments the way the (start_date, id) index reads backwards', () => {
    expect(page).toContain(".order('start_date', { ascending: false, nullsFirst: true }).order('id', { ascending: false })")
  })
  it('is in the admin menu and linked from the Command Center', () => {
    expect(readFileSync('app/admin/_components/AdminNavigation.tsx', 'utf8')).toContain("href: '/admin/tournaments'")
    expect(readFileSync('app/admin/operations/page.tsx', 'utf8')).toContain('href="/admin/tournaments"')
  })
  it.each(['title', 'noSlipTitle', 'waitingTitle', 'rejectedTitle', 'allTitle', 'countsNotReady', 'queuesNotReady', 'late'])('%s has Thai and English text', key => {
    expect((th.adminTournaments as unknown as Record<string, string>)[key]).toBeTruthy()
    expect((en.adminTournaments as unknown as Record<string, string>)[key]).toBeTruthy()
  })
})
