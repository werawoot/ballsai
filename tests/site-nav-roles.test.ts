import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { MAX_NAV_ITEMS, NAV_ITEMS, activeNavItem, navItemsFor, rolePlan } from '@/lib/site-nav'

// Owner, 9 Oct 2026 (approved mockup "BallDoenSai ตัวอย่าง UX ตามบทบาท"): the bottom bar
// belongs to the person's role, and its first tab is their main job.
const ids = (kind: Parameters<typeof navItemsFor>[0]) => navItemsFor(kind).map(item => item.id)

describe('a bottom bar per role', () => {
  it('opens on each role\'s main job', () => {
    // ADR-015 (owner, 8 Nov 2026): the athlete MVP is training first, four tabs: home,
    // training, progress and profile. The card and tournaments live under profile now;
    // notifications stay the bell on the home page.
    expect(ids('athlete')).toEqual(['myHome', 'training', 'progress', 'me'])
    expect(ids('guardian')).toEqual(['today', 'kids', 'tournaments', 'notifications', 'profile'])
    expect(ids('coach')).toEqual(['today', 'team', 'plan', 'notifications', 'profile'])
    expect(ids('organizer')).toEqual(['manage', 'results', 'tournaments', 'notifications', 'profile'])
  })

  it('keeps the general bar for signed-out visitors, venues and sponsors', () => {
    for (const kind of [null, 'venue', 'sponsor'] as const) expect(navItemsFor(kind)).toBe(NAV_ITEMS)
  })

  it('stays within five tabs, never repeats one, and always keeps notifications and profile', () => {
    for (const kind of ['athlete', 'guardian', 'coach', 'organizer'] as const) {
      const items = navItemsFor(kind)
      expect(items.length).toBeLessThanOrEqual(MAX_NAV_ITEMS)
      expect(new Set(items.map(item => item.href)).size).toBe(items.length)
    }
    for (const kind of ['guardian', 'coach', 'organizer'] as const) {
      expect(ids(kind)).toContain('notifications')
      expect(ids(kind)).toContain('profile')
    }
  })

  it('gives the athlete a home tab on their own page and a profile tab that keeps the rest', () => {
    const items = navItemsFor('athlete')
    expect(items.find(item => item.id === 'myHome')?.href).toBe('/profile')
    expect(items.find(item => item.id === 'me')?.href).toBe('/me')
    // Every page the general profile tab owned still lights a tab of the athlete bar.
    const general = NAV_ITEMS.find(item => item.id === 'profile')!
    for (const prefix of [...general.owns, '/notifications']) expect(activeNavItem(prefix, items), prefix).not.toBeNull()
  })

  it('lights the right tab inside a role bar', () => {
    expect(activeNavItem('/training/u14-game-skills-01', navItemsFor('athlete'))).toBe('training')
    expect(activeNavItem('/progress', navItemsFor('athlete'))).toBe('progress')
    expect(activeNavItem('/card', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/career', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/profile', navItemsFor('athlete'))).toBe('myHome')
    expect(activeNavItem('/tournaments/abc', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/me', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/team-members', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/notifications', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/profile/edit', navItemsFor('athlete'))).toBe('me')
    expect(activeNavItem('/guardian', navItemsFor('guardian'))).toBe('kids')
    expect(activeNavItem('/match-plan', navItemsFor('coach'))).toBe('plan')
    expect(activeNavItem('/dashboard', navItemsFor('organizer'))).toBe('manage')
    expect(activeNavItem('/dashboard/tournaments/abc/fixtures', navItemsFor('organizer'))).toBe('manage')
    expect(activeNavItem('/dashboard/results', navItemsFor('organizer'))).toBe('results')
    // A page no tab owns lights none, as in the general bar.
    expect(activeNavItem('/terms', navItemsFor('coach'))).toBeNull()
  })

  it('names every tab in Thai and English', () => {
    for (const kind of ['athlete', 'guardian', 'coach', 'organizer'] as const) {
      for (const item of navItemsFor(kind)) {
        expect((th.nav.items as Record<string, string>)[item.id], item.id).toMatch(/[฀-๿]/)
        expect((en.nav.items as Record<string, string>)[item.id], item.id).toBeTruthy()
      }
    }
  })
})

// T60: the bar read the person's profile row on every route change to pick its tabs. The
// role is now remembered per tab and per account, and read again only where it can change.
describe('when the bottom bar reads the role again', () => {
  const me = '11111111-1111-4111-8111-111111111111'
  it('reads it once per account in a tab', () => {
    expect(rolePlan(null, me, '/ranking')).toEqual({ use: null, read: true })
    expect(rolePlan(JSON.stringify({ userId: me, kind: 'coach' }), me, '/ranking')).toEqual({ use: 'coach', read: false })
  })

  it('never shows one account the role remembered for another', () => {
    expect(rolePlan(JSON.stringify({ userId: 'someone-else', kind: 'organizer' }), me, '/ranking')).toEqual({ use: null, read: true })
    // The old cache held a bare kind with no account: it is not trusted.
    expect(rolePlan('organizer', me, '/ranking')).toEqual({ use: null, read: true })
  })

  it('reads it again where a role is chosen or shown, so a change shows at once', () => {
    const cached = JSON.stringify({ userId: me, kind: 'athlete' })
    expect(rolePlan(cached, me, '/welcome')).toEqual({ use: 'athlete', read: true })
    expect(rolePlan(cached, me, '/profile')).toEqual({ use: 'athlete', read: true })
    expect(rolePlan(cached, me, '/me')).toEqual({ use: 'athlete', read: true })
  })

  it('keeps nothing for a signed-out visitor', () => {
    expect(rolePlan(JSON.stringify({ userId: me, kind: 'coach' }), null, '/ranking')).toEqual({ use: null, read: false })
  })
})
