// The one bottom navigation for the whole app, and the rules that decide what it shows.
//
// There used to be four separate bottom bars -- a 9-item `SiteNav` on seven pages, a
// light 5-item bar hand-written into the home page, and two more inline copies in
// `/dashboard` and `/players/[id]` -- plus 36 pages with none at all. They disagreed on
// items, order, colour and height, and the 9-item one could not fit a phone: nine
// 64px-minimum items need 576px, a 375px screen has 375, and a fixed bar cannot scroll,
// so the last few destinations were simply unreachable on mobile.
//
// Both platform guides cap a bottom bar at five destinations (Apple HIG tab bars,
// Material 3 navigation bar: "3-5"). The four that no longer fit are reached from the
// Profile tab instead; see `PROFILE_MENU`.
//
// Kept free of React so every rule here can be tested directly.

import { parseAppMode, type AppMode } from '@/lib/app-mode'
import type { HomeKind } from '@/lib/role-home'

export type NavItemId = 'home' | 'compete' | 'tournaments' | 'notifications' | 'profile'
  // Role tabs (owner, 9 Oct 2026): the bar belongs to the person's role. See ROLE_NAV.
  | 'training' | 'card' | 'team' | 'kids' | 'plan' | 'manage' | 'results'
  // The athlete's own home (/profile) and profile (/me), owner 2 Nov 2026.
  | 'myHome' | 'me'
  // The athlete's progress tab (ADR-015, owner 8 Nov 2026).
  | 'progress'
  // The day of a guardian or a coach (owner, 1 Jan 2027).
  | 'today'

export type NavItem = {
  id: NavItemId
  href: string
  // The visible name is not here: it is `nav.items.<id>` in messages/*.json.
  /**
   * Route prefixes that belong to this tab. A page reached from inside a tab keeps that
   * tab lit, so the scout always knows where they are and one tap takes them back.
   */
  owns: readonly string[]
}

// The general bar, for someone signed out or without a role bar (owner, 9 Dec 2026): DOENSAI is a
// training app first, so the bar is home, training, and one tab for everything about competing
// ("เตรียมออกไปแข่งขัน", /compete), which owns tournaments and the athletes, ranking and Hall of
// Fame views that used to be the "discover" tab.
export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', href: '/', owns: [] },
  { id: 'training', href: '/training', owns: ['/training', '/today'] },
  { id: 'compete', href: '/compete', owns: ['/compete', '/tournaments', '/athletes', '/ranking', '/hall-of-fame', '/players', '/scout'] },
  { id: 'notifications', href: '/notifications', owns: ['/notifications'] },
  {
    id: 'profile',
    href: '/profile',
    owns: [
      '/profile', '/career', '/card', '/team-members', '/guardian', '/organization',
      '/venues', '/venue', '/sponsorships', '/sponsor', '/match-plan', '/bds-wallet', '/dashboard',
    ],
  },
] as const

// --- Role bars ---------------------------------------------------------------------
//
// Approved mockup, 9 Oct 2026: a signed-in athlete, guardian, coach or organizer sees a bar
// whose first tab is their main job, with notifications and profile always kept. Venue
// owners and sponsors keep the general bar until their own is designed. Profile owns every
// route of the general Profile tab that a role tab does not claim, so nothing loses its tab.

export type NavKind = 'athlete' | 'guardian' | 'coach' | 'organizer' | 'venue' | 'sponsor'

const GENERAL_PROFILE = NAV_ITEMS.find(item => item.id === 'profile')!
const NOTIFICATIONS = NAV_ITEMS.find(item => item.id === 'notifications')!
// Role bars keep their own tournaments tab.
const TOURNAMENTS: NavItem = { id: 'tournaments', href: '/tournaments', owns: ['/tournaments'] }

// A guardian's and a coach's bar opens on their day (owner, 1 Jan 2027; lib/role-today.ts).
const TODAY: NavItem = { id: 'today', href: '/today', owns: ['/today'] }

/** `under`: pages without a tab of their own in this bar, kept under the profile tab. */
function roleBar(first: NavItem[], middle: NavItem[] = [], under: readonly string[] = []): readonly NavItem[] {
  const claimed = [...first, ...middle].flatMap(item => item.owns)
  const profile: NavItem = { ...GENERAL_PROFILE, owns: [...GENERAL_PROFILE.owns.filter(prefix => !claimed.includes(prefix)), ...under] }
  return [...first, ...middle, NOTIFICATIONS, profile]
}

// The athlete bar (ADR-015, owner 8 Nov 2026: training first): their own home, training,
// progress and profile. The card, history and tournaments are rows of /me, so the profile tab
// owns them; notifications are the bell on the home page and a row of /me. The profile tab
// owns every page the general profile tab owned that no other tab claims.
const ATHLETE_CLAIMS = ['/profile', '/training', '/progress']
const athleteBar: readonly NavItem[] = [
  { id: 'myHome', href: '/profile', owns: ['/profile'] },
  { id: 'training', href: '/training', owns: ['/training', '/today'] },
  { id: 'progress', href: '/progress', owns: ['/progress'] },
  { id: 'me', href: '/me', owns: ['/me', '/profile/edit', '/notifications', '/tournaments', ...GENERAL_PROFILE.owns.filter(prefix => !ATHLETE_CLAIMS.includes(prefix))] },
]

// Training mode (owner, 4 Dec 2026; sql/122): the athlete's app is a training app first. Its
// bar starts on training and keeps the card one tap away; their compete home (/profile) and
// everything else that is theirs sits under the profile tab until they switch.
const TRAINING_CLAIMS = ['/training', '/progress', '/card']
const athleteTrainingBar: readonly NavItem[] = [
  // Its first tab opens on today (/today); the programmes, drills and runs behind it stay in it.
  { id: 'training', href: '/today', owns: ['/today', '/training'] },
  { id: 'progress', href: '/progress', owns: ['/progress'] },
  { id: 'card', href: '/card', owns: ['/card'] },
  { id: 'me', href: '/me', owns: ['/me', '/notifications', '/tournaments', ...GENERAL_PROFILE.owns.filter(prefix => !TRAINING_CLAIMS.includes(prefix))] },
]

export const ROLE_NAV: Readonly<Record<'athlete' | 'guardian' | 'coach' | 'organizer', readonly NavItem[]>> = {
  athlete: athleteBar,
  guardian: roleBar([TODAY, { id: 'kids', href: '/guardian', owns: ['/guardian'] }], [TOURNAMENTS]),
  // Five tabs is the ceiling: tournaments are a row of the coach's /profile (lib/role-home.ts).
  coach: roleBar([
    TODAY,
    { id: 'team', href: '/team-members', owns: ['/team-members'] },
    { id: 'plan', href: '/match-plan', owns: ['/match-plan'] },
  ], [], TOURNAMENTS.owns),
  organizer: roleBar([
    { id: 'manage', href: '/dashboard', owns: ['/dashboard'] },
    { id: 'results', href: '/dashboard/results', owns: ['/dashboard/results'] },
  ], [TOURNAMENTS]),
}

/** The bar for this person: their role's, or the general one when signed out or unknown. */
export function navItemsFor(kind: NavKind | null | undefined, mode?: AppMode | null): readonly NavItem[] {
  if (kind === 'athlete' && mode === 'training') return athleteTrainingBar
  return kind && kind in ROLE_NAV ? ROLE_NAV[kind as keyof typeof ROLE_NAV] : NAV_ITEMS
}

/** Which tab carries the unread count: notifications, else the athlete's home, else profile. */
export function unreadBadgeTab(items: readonly NavItem[]): NavItemId | null {
  for (const id of ['notifications', 'myHome', 'me'] as const) if (items.some(item => item.id === id)) return id
  return null
}

/**
 * The mode remembered with the role (rolePlan's cache), for this account only. `undefined`:
 * never read for this account in this tab, so read it; `null`: read, and not set (before
 * sql/122), which keeps today's bar without asking again on every route.
 */
export function cachedAppMode(cached: string | null, userId: string | null): AppMode | null | undefined {
  if (!userId || !cached) return undefined
  try {
    const saved = JSON.parse(cached) as { userId?: unknown; mode?: unknown }
    if (!saved || saved.userId !== userId || !('mode' in saved)) return undefined
    return parseAppMode(saved.mode)
  } catch { return undefined }
}

/** Where the bar keeps the role it read, per browser tab (rolePlan). */
export const NAV_KIND_KEY = 'bds-nav-kind'
const NAV_KINDS: readonly NavKind[] = ['athlete', 'guardian', 'coach', 'organizer', 'venue', 'sponsor']
// Where a role is chosen (/welcome) or its home is shown (/profile): the bar reads it again
// there, so a change of role shows without a new tab.
const ROLE_READ_PATHS = ['/welcome', '/profile', '/me']

/**
 * T60. The bar's tabs depend on the role, which used to be read on every route change. It is
 * remembered per tab (sessionStorage, `cached`) together with the account it belongs to, and
 * read again only for another account, a first visit, or where the role can change. `use` is
 * what to draw now; `read` says whether to ask the database. A convenience, never a
 * permission: RLS guards every page the tabs lead to.
 */
export function rolePlan(cached: string | null, userId: string | null, pathname: string): { use: NavKind | null; read: boolean } {
  if (!userId) return { use: null, read: false }
  let use: NavKind | null = null
  try {
    const saved = cached ? JSON.parse(cached) as { userId?: unknown; kind?: unknown } : null
    if (saved && saved.userId === userId && NAV_KINDS.includes(saved.kind as NavKind)) use = saved.kind as NavKind
  } catch { /* a bare kind from before T60, or anything else: not trusted */ }
  return { use, read: use === null || ROLE_READ_PATHS.includes(pathname) }
}

/** The platform ceiling. A test holds the list to it so a sixth tab cannot creep back in. */
export const MAX_NAV_ITEMS = 5

/**
 * Where the destinations that left the bar now live. Each one must stay reachable in one
 * tap from the Profile tab of the people it is for (MENU_FOR), or removing it from the bar
 * would have deleted it for them.
 */
export const PROFILE_MENU = [
  { href: '/venues', label: 'จองสนาม', hint: 'หาสนามและดูคำขอจองของทีม' },
  { href: '/sponsorships', label: 'โอกาสสนับสนุน', hint: 'ทุนและโอกาสจากแบรนด์ที่เปิดรับ' },
  { href: '/team-members', label: 'สมาชิกทีม', hint: 'คำเชิญเข้าทีมและรายชื่อทีมของฉัน' },
  { href: '/career', label: 'ประวัติการเล่นของฉัน', hint: 'เส้นทางและผลงานที่ยืนยันแล้ว' },
] as const

// Pages about a person's own playing, and the other roles that have a use for them: sponsorships are
// applied for by an athlete, and their guardian may look. A page not named here is for everyone.
const MENU_FOR: Partial<Record<string, readonly HomeKind[]>> = { '/career': [], '/sponsorships': ['guardian'] }

/** The menu for this role; everything for an athlete, and for anyone who also plays. */
export function profileMenu(kind: HomeKind, hasAthleteProfile: boolean) {
  if (kind === 'athlete' || hasAthleteProfile) return [...PROFILE_MENU]
  return PROFILE_MENU.filter(item => MENU_FOR[item.href]?.includes(kind) ?? true)
}

/** The three views that used to be separate tabs, now one tab with a switch inside. */
export const DISCOVER_TABS = [
  { href: '/athletes', label: 'นักกีฬา' },
  { href: '/ranking', label: 'อันดับ' },
  { href: '/hall-of-fame', label: 'หอเกียรติยศ' },
] as const

/**
 * Routes that are not places to navigate between. Sign-in and onboarding are task flows
 * with their own single way forward, and `/admin` is a separate workspace with its own
 * navigation shell; a consumer tab bar on top of either would be a second, competing exit.
 */
const HIDDEN_ON = ['/login', '/welcome', '/admin'] as const

/** Segment-aware prefix match: `/venue` owns `/venue/x` but not `/venues`. */
export function isWithin(pathname: string, prefix: string): boolean {
  if (prefix === '/') return pathname === '/'
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function showsSiteNav(pathname: string): boolean {
  if (isWithin(pathname, '/training/try') || /^\/training\/[^/]+\/session\/?$/.test(pathname)) return false
  return !HIDDEN_ON.some(prefix => isWithin(pathname, prefix))
}

/**
 * The tab to light for a route. `null` for pages that sit outside every tab -- terms,
 * privacy -- where lighting one would claim a location the user is not in.
 */
export function activeNavItem(pathname: string, items: readonly NavItem[] = NAV_ITEMS): NavItemId | null {
  if (pathname === '/') return items.some(item => item.id === 'home') ? 'home' : null
  // Longest matching prefix wins, so a more specific owner can never be shadowed.
  let best: { id: NavItemId; length: number } | null = null
  for (const item of items) {
    for (const prefix of item.owns) {
      if (isWithin(pathname, prefix) && (best === null || prefix.length > best.length)) {
        best = { id: item.id, length: prefix.length }
      }
    }
  }
  return best?.id ?? null
}

/**
 * Whether tapping `href` from `pathname` actually goes somewhere. Tapping the tab you are
 * already on must not start a loading indicator that no navigation will ever finish.
 */
export function isCurrentDestination(pathname: string, href: string): boolean {
  return pathname === href
}

// --- Navigation feedback -------------------------------------------------------------
//
// A tap must answer immediately, before the next page has rendered anything. The bar
// holds the tapped destination until the route changes -- any change, because a route
// that moved has either landed where we asked or been replaced by somewhere newer. If it
// never changes -- the request failed, or the user went back before it landed -- the
// watchdog clears it, because a loading indicator that never ends is worse than none.

/**
 * A tap in flight: where it is going, and the route it was made FROM. `from` is what
 * lets the phase be derived rather than tracked -- the moment the route is no longer
 * `from`, the navigation has landed, with no effect needed to notice. `null` means the
 * watchdog gave up on it.
 */
export type NavPending = { href: string; from: string | null } | null

export type NavPhase = 'idle' | 'loading' | 'done'

/** Long enough that a slow server render is not cut short on a phone. */
export const NAV_PENDING_WATCHDOG_MS = 12_000

export function startNavigation(pathname: string, href: string): NavPending {
  return isCurrentDestination(pathname, href) ? null : { href, from: pathname }
}

/**
 * `loading` while we are still on the route the tap was made from; `done` once we are
 * anywhere else -- landed where asked, or replaced by somewhere newer -- so the bar can
 * finish and fade; `idle` when nothing is pending.
 */
export function navigationPhase(pending: NavPending, pathname: string): NavPhase {
  if (pending === null) return 'idle'
  return pending.from === pathname ? 'loading' : 'done'
}

/** The watchdog's way out: finish the bar as if it landed, rather than freeze it. */
export function abandonNavigation(pending: NavPending): NavPending {
  return pending === null ? null : { ...pending, from: null }
}

/**
 * Whether a click should start the loading feedback at all. A modified or non-primary
 * click opens a new tab or window and leaves this page exactly where it is, so showing a
 * loader here would announce a navigation that is happening somewhere else.
 */
export function isPlainPrimaryClick(event: {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  defaultPrevented: boolean
}): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.defaultPrevented
}

/** The parts of an `<a>` that decide whether following it leaves this page in this tab. */
export type LinkAttributes = {
  /** The raw `href` attribute, resolved against `current` here. */
  href: string | null
  target: string | null
  download: boolean
  /**
   * `data-no-progress` on the `<a>`: the way out for a link whose own handler may keep the
   * user on this page (a confirm, a client-side action). Without it the bar would run
   * until the watchdog, 12 seconds, announcing a navigation that never started.
   */
  noProgress: boolean
}

/**
 * The route a click on an in-app link is about to load, or `null` when the loading bar
 * must stay still. The bottom bar and every other link on the page share this rule, so a
 * tap anywhere answers the same way.
 *
 * It stays still whenever this tab will not render a new route: a modified or middle
 * click, `target="_blank"` (or any named target), `download`, another origin (including
 * `mailto:` and `tel:`), and any link to the path already showing -- a hash jump, the same
 * page, or the same page with a new query. The last is a deliberate gap: the phase is
 * derived from the pathname alone, so a query-only change would never be seen to land and
 * would sit in `loading` until the watchdog.
 */
export function linkNavigationTarget(
  click: Parameters<typeof isPlainPrimaryClick>[0],
  link: LinkAttributes,
  current: string,
): string | null {
  if (!isPlainPrimaryClick(click)) return null
  if (link.href === null || link.download || link.noProgress) return null
  if (link.target && link.target.toLowerCase() !== '_self') return null
  return navigationTarget(link.href, current)
}

/**
 * The address a tapped link leads to inside the site, or null when the tap stays on this very address (a #section
 * too), leaves the site or opens elsewhere. Unlike linkNavigationTarget it counts a change of the query alone.
 */
export function tappedUrl(click: Parameters<typeof isPlainPrimaryClick>[0], link: LinkAttributes, current: string): string | null {
  if (!isPlainPrimaryClick(click) || link.href === null || link.download || link.noProgress) return null
  if (link.target && link.target.toLowerCase() !== '_self') return null
  try {
    const from = new URL(current), to = new URL(link.href, from)
    return to.origin === from.origin && to.pathname + to.search !== from.pathname + from.search ? to.pathname + to.search : null
  } catch { return null }
}

/**
 * The path a navigation to `href` lands on, or null when it stays on this page (only the query
 * changes) or leaves the site. Shared by tapped links and navigations started by code.
 */
export function navigationTarget(href: string, current: string): string | null {
  let from: URL
  let to: URL
  try {
    from = new URL(current)
    to = new URL(href, from)
  } catch {
    return null
  }
  if (to.origin !== from.origin) return null
  if (to.pathname === from.pathname) return null
  return to.pathname
}

// A navigation started by code (after a write) asks the bar for the same progress line and live
// region as a tapped link. The bar listens on window; nothing else does.
export const NAVIGATION_START_EVENT = 'doensai:navigation-start'

// Call it outside any React transition: the bar's state update would otherwise wait for the
// navigation to commit.
export function announceNavigation(href: string) {
  window.dispatchEvent(new CustomEvent(NAVIGATION_START_EVENT, { detail: href }))
}
