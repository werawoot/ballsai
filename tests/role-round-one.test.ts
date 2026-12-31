import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import { roleHome } from '@/lib/role-home'
import { PROFILE_MENU, profileMenu } from '@/lib/site-nav'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }))
import GuardianLinksClient from '@/app/guardian/GuardianLinksClient'

// Owner, 31 Dec 2026 ("เริ่มแก้รอบแรกเลยครับ"): the small repairs of the guardian, coach and
// organizer pages. The coach's page order is in team-members-page.test.ts, the organizer's
// cards in dashboard-page.test.ts, and unlinking a child in the registration browser flow.
const guardian = (links: unknown[]) => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>,
  { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never, createElement(GuardianLinksClient as ComponentType<never>, { isGuardian: true, links, incoming: [] } as never)))

describe('guardian', () => {
  it('reads the three steps in a light colour on the dark page', () => {
    const steps = guardian([]).match(/<section[^>]*class="guardian-steps"[\s\S]*?<\/section>/)![0]
    expect(steps).not.toContain('#555')
    expect(steps).toContain('color:rgba(255,255,255,.72)')
  })
  it('says before unlinking that the child\'s public profile may be turned off (sql/21)', () => {
    expect(th.guardianPage.revokeQuestion).toContain('{name}')
    expect(th.guardianPage.revokeQuestion).toContain('โปรไฟล์สาธารณะของลูกจะถูกปิดทันที')
  })
})

describe('coach', () => {
  it('invites to an own team from its page, where the LINE link is', () => {
    const club = { id: 'c', name: 'c', status: 'draft', accepted: 0, pending: 0, kind: 'club' as const }
    expect(roleHome('coach', { teams: [club], ownTeams: true }).primary).toEqual({ key: 'inviteByLink', href: '/team-members/c#tp-join' })
  })
  it('still invites to a tournament team by its registration form', () => {
    const entry = { id: 'e', name: 'e', status: 'draft', accepted: 0, pending: 0, kind: 'entry' as const }
    expect(roleHome('coach', { teams: [entry], ownTeams: true }).primary).toEqual({ key: 'inviteAthletes', href: '/team-members?team=e#tm-teams' })
  })
})

describe('organizer', () => {
  const facts = { tournaments: 1, pendingTeams: 0, confirmedTeams: 0, openTournaments: 1 }
  it('is asked to invite teams while no team is confirmed, not to record a result', () => {
    const home = roleHome('organizer', facts)
    expect(home.primary).toEqual({ key: 'inviteTeams', href: '/dashboard#my-tournaments' })
    expect(home.rows.map(row => row.key)).not.toContain('recordResults')
  })
  it('is sent to open registration when nothing is open', () => {
    expect(roleHome('organizer', { ...facts, openTournaments: 0 }).primary).toEqual({ key: 'myTournaments', href: '/dashboard' })
  })
  it('records results once a team is confirmed', () => {
    expect(roleHome('organizer', { ...facts, confirmedTeams: 1 }).primary.key).toBe('recordResults')
  })
})

describe('shortcuts', () => {
  const hrefs = (kind: Parameters<typeof profileMenu>[0], plays = false) => profileMenu(kind, plays).map(item => item.href)
  it('keeps every shortcut for an athlete, and for anyone who also plays', () => {
    expect(profileMenu('athlete', true)).toEqual([...PROFILE_MENU])
    expect(hrefs('coach', true)).toContain('/career')
  })
  it('offers no athlete\'s page to someone who does not play', () => {
    for (const kind of ['guardian', 'coach', 'organizer', 'venue', 'sponsor'] as const) expect(hrefs(kind)).not.toContain('/career')
    expect(hrefs('guardian')).toContain('/sponsorships')
    expect(hrefs('organizer')).not.toContain('/sponsorships')
    for (const kind of ['guardian', 'coach', 'organizer'] as const) expect(hrefs(kind)).toEqual(expect.arrayContaining(['/venues', '/team-members']))
  })
})

describe('Thai headings', () => {
  // Thai stacks vowels and tone marks above and below the line: under about 1.2 they touch the next line.
  it.each(['app/dashboard/page.tsx', 'app/dashboard/create/page.tsx', 'app/dashboard/tournaments/[id]/edit/page.tsx'])('have room between two lines in %s', file => {
    const height = Number(readFileSync(file, 'utf8').match(/<h1[^>]*lineHeight: ([\d.]+)/)![1])
    expect(height).toBeGreaterThanOrEqual(1.2)
  })
  it('have room on the error and not-found pages', () => {
    expect(Number(readFileSync('app/globals.css', 'utf8').match(/\.site-fallback h1 \{[^}]*line-height: ([\d.]+)/)![1])).toBeGreaterThanOrEqual(1.15)
  })
})
