import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APP_MODES, appModeLanding, appModeProblem, effectiveAppMode, parseAppMode } from '@/lib/app-mode'
import { NAV_ITEMS, activeNavItem, cachedAppMode, navItemsFor, unreadBadgeTab } from '@/lib/site-nav'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// Owner, 4 Dec 2026: the app opens as a training app first; an athlete moves to the competition
// side when they want to, and the tabs change with it (sql/122, profiles.app_mode).
const ids = (mode: Parameters<typeof navItemsFor>[1]) => navItemsFor('athlete', mode).map(item => item.id)

describe('the mode', () => {
  it('is training or compete, nothing else', () => {
    expect(APP_MODES).toEqual(['training', 'compete'])
    expect(parseAppMode('training')).toBe('training')
    expect(parseAppMode('compete')).toBe('compete')
    expect(parseAppMode('admin')).toBeNull()
    expect(parseAppMode(undefined)).toBeNull()
  })

  it('falls back to compete when it cannot be read, so nothing changes before sql/122', () => {
    expect(effectiveAppMode(null)).toBe('compete')
    expect(effectiveAppMode('training')).toBe('training')
  })

  it('lands a training athlete on training and a competing one on their home', () => {
    expect(appModeLanding('training')).toBe('/training')
    expect(appModeLanding('compete')).toBe('/profile')
  })

  it('names what the database refuses', () => {
    expect(appModeProblem({ code: 'PGRST202', message: '' })).toBe('notReady')
    expect(appModeProblem({ message: 'APP_MODE_INVALID' })).toBe('failed')
    expect(appModeProblem(null)).toBeNull()
  })
})

describe('the athlete bar per mode', () => {
  it('in training mode: train, progress, card, profile', () => {
    expect(ids('training')).toEqual(['training', 'progress', 'card', 'me'])
  })

  it('keeps the unread count on a tab in every bar', () => {
    expect(unreadBadgeTab(navItemsFor('athlete', 'training'))).toBe('me')
    expect(unreadBadgeTab(navItemsFor('athlete', 'compete'))).toBe('myHome')
    expect(unreadBadgeTab(navItemsFor('coach'))).toBe('notifications')
  })

  it('in compete mode, or unknown: the bar athletes have today', () => {
    expect(ids('compete')).toEqual(['myHome', 'training', 'progress', 'me'])
    expect(ids(null)).toEqual(['myHome', 'training', 'progress', 'me'])
    expect(ids(undefined)).toEqual(['myHome', 'training', 'progress', 'me'])
  })

  it('changes no other role', () => {
    for (const kind of ['guardian', 'coach', 'organizer'] as const) expect(navItemsFor(kind, 'training')).toBe(navItemsFor(kind))
    expect(navItemsFor(null, 'training')).toBe(NAV_ITEMS)
  })

  it('still lights a tab for every page the general profile tab owned', () => {
    const items = navItemsFor('athlete', 'training')
    const general = NAV_ITEMS.find(item => item.id === 'profile')!
    for (const prefix of [...general.owns, '/notifications', '/tournaments', '/me']) expect(activeNavItem(prefix, items), prefix).not.toBeNull()
    expect(activeNavItem('/training/u14-game-skills-01', items)).toBe('training')
    expect(activeNavItem('/card', items)).toBe('card')
    expect(activeNavItem('/profile', items)).toBe('me')
  })

  it('remembers the mode with the account it belongs to, never another\'s', () => {
    const me = '11111111-1111-4111-8111-111111111111'
    expect(cachedAppMode(JSON.stringify({ userId: me, kind: 'athlete', mode: 'training' }), me)).toBe('training')
    expect(cachedAppMode(JSON.stringify({ userId: 'other', kind: 'athlete', mode: 'training' }), me)).toBeUndefined()
    expect(cachedAppMode('garbage', me)).toBeUndefined()
    // Never read for this account (a cache from before the modes): read it once.
    expect(cachedAppMode(JSON.stringify({ userId: me, kind: 'athlete' }), me)).toBeUndefined()
    // Read and not set (before sql/122): keep today's bar, do not ask again on every route.
    expect(cachedAppMode(JSON.stringify({ userId: me, kind: 'athlete', mode: null }), me)).toBeNull()
    expect(cachedAppMode(JSON.stringify({ userId: me, kind: 'athlete', mode: 'pro' }), me)).toBeNull()
  })
})

describe('the switch', () => {
  const sw = readFileSync('app/me/AppModeSwitch.tsx', 'utf8')
  const me = readFileSync('app/me/page.tsx', 'utf8')
  const profile = readFileSync('app/profile/page.tsx', 'utf8')
  const nav = readFileSync('components/SiteNav.tsx', 'utf8')

  it('changes only the own mode, through the database function', () => {
    expect(sw).toMatch(/rpc\('set_my_app_mode', \{ p_mode: /)
    expect(sw).not.toMatch(/from\('profiles'\)/)
    expect(sw).toMatch(/APP_MODE_EVENT/)
    // Consent rules are pointed to only when something is missing, never changed here.
    expect(sw).toMatch(/current === 'compete' && profileMissing/)
  })

  it('is offered to athletes on /me', () => {
    expect(me).toMatch(/kind === 'athlete' && appMode && <AppModeSwitch mode=\{appMode\} profileMissing=\{/)
  })

  it('sends a training athlete from the compete home to training', () => {
    expect(profile).toMatch(/redirect\(appModeLanding\('training'\)\)/)
  })

  it('makes the bar follow a switch at once', () => {
    expect(nav).toMatch(/APP_MODE_EVENT/)
    expect(nav).toMatch(/navItemsFor\(kind, mode\)/)
    // The floating pill is the training bar's alone.
    expect(nav).toMatch(/kind === 'athlete' && mode === 'training' \? ' is-pill'/)
  })

  it('has its words in Thai and English', () => {
    for (const key of ['title', 'training', 'trainingHint', 'compete', 'competeHint', 'competeTeam', 'competeProfile', 'competeProfileLink', 'working', 'notReady', 'failed']) {
      expect(th.mePage.mode, key).toHaveProperty(key)
      expect(en.mePage.mode, key).toHaveProperty(key)
    }
  })
})
