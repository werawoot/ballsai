'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Bell, ChartColumnIncreasing, CircleUserRound, ClipboardCheck, ClipboardList, Dumbbell, House, IdCard, LayoutDashboard, Shield, Sun, Trophy, User, Users, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { fetchUnreadNotificationCount } from '@/lib/notification-count'
import { unreadBadge } from '@/lib/notification-unread'
import { homeKind } from '@/lib/role-home'
import { APP_MODE_EVENT, parseAppMode, type AppMode } from '@/lib/app-mode'
import { fetchMyAppMode } from '@/lib/app-mode-data'
import {
  NAV_PENDING_WATCHDOG_MS,
  abandonNavigation,
  activeNavItem,
  unreadBadgeTab,
  cachedAppMode,
  linkNavigationTarget,
  navigationTarget,
  NAVIGATION_START_EVENT,
  navItemsFor,
  navigationPhase,
  rolePlan,
  showsSiteNav,
  startNavigation,
  type NavItemId,
  type NavKind,
  type NavPending,
} from '@/lib/site-nav'

// Rendered once, by the root layout, for every route that `showsSiteNav` allows. Pages
// must not render their own bottom bar; a test sweeps for that.

const ICONS: Record<NavItemId, LucideIcon> = {
  home: House,
  compete: Trophy,
  tournaments: ClipboardList,
  notifications: Bell,
  profile: User,
  training: Dumbbell,
  card: IdCard,
  team: Shield,
  kids: Users,
  plan: LayoutDashboard,
  manage: Trophy,
  results: ClipboardCheck,
  myHome: House,
  progress: ChartColumnIncreasing,
  me: CircleUserRound,
  today: Sun,
}

// The role seen last in this tab, with the account it belongs to (lib/site-nav rolePlan).
// Per tab and per session only: a convenience, never a permission.
const KIND_KEY = 'bds-nav-kind'
const readCachedRole = (): string | null => {
  try { return window.sessionStorage.getItem(KIND_KEY) } catch { return null }
}

/** How long the progress bar takes to fill and fade once the new route has arrived. */
const FINISH_MS = 450

export default function SiteNav() {
  const pathname = usePathname() ?? '/'
  const t = useTranslations('nav')
  const visible = showsSiteNav(pathname)
  const [pending, setPending] = useState<NavPending>(null)
  const [unread, setUnread] = useState<number | null>(null)
  const [guest, setGuest] = useState<boolean | null>(null)
  const home = useTranslations('homePage')
  const [kind, setKind] = useState<NavKind | null>(null)
  // Training or compete (sql/122); null until read, or before sql/122, which keeps today's bar.
  const [mode, setMode] = useState<AppMode | null>(null)

  // Derived, not tracked: the tap is loading while we are still on the route it was made
  // from, and done the moment we are anywhere else.
  const phase = navigationPhase(pending, pathname)

  // Landed: let the bar complete and fade, then forget the tap.
  useEffect(() => {
    if (phase !== 'done') return
    const id = window.setTimeout(() => setPending(null), FINISH_MS)
    return () => window.clearTimeout(id)
  }, [phase])

  // Never landed -- the request failed, or the user went back first. Finish the bar as if
  // it had, because a loader that never ends is worse than none.
  useEffect(() => {
    if (phase !== 'loading') return
    const id = window.setTimeout(() => setPending(abandonNavigation), NAV_PENDING_WATCHDOG_MS)
    return () => window.clearTimeout(id)
  }, [phase, pending])

  // Every in-app link starts the same feedback as a tab, not only the five in the bar.
  // Listened for in the capture phase: next/link calls preventDefault() on each click it
  // routes itself, so by the bubble phase every in-app link would look already handled.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a') : null
      if (!(anchor instanceof HTMLAnchorElement)) return
      const destination = linkNavigationTarget(event, {
        href: anchor.getAttribute('href'),
        target: anchor.getAttribute('target'),
        download: anchor.hasAttribute('download'),
        noProgress: anchor.hasAttribute('data-no-progress'),
      }, window.location.href)
      if (destination === null) return
      const next = startNavigation(pathname, destination)
      if (next !== null) setPending(next)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [pathname])

  // A navigation started by code after a write (announceNavigation) gets the same feedback.
  useEffect(() => {
    const onStart = (event: Event) => {
      const href = (event as CustomEvent<unknown>).detail
      const destination = typeof href === 'string' ? navigationTarget(href, window.location.href) : null
      if (destination === null) return
      const next = startNavigation(pathname, destination)
      if (next !== null) setPending(next)
    }
    window.addEventListener(NAVIGATION_START_EVENT, onStart)
    return () => window.removeEventListener(NAVIGATION_START_EVENT, onStart)
  }, [pathname])

  // The unread badge is read in the browser. Fetching it in the root layout would make
  // every page read cookies and so stop the statically rendered ones being static. The
  // session is read locally (no network) and RLS on `notifications` is the real guard;
  // this only decides whether to draw a number. It refreshes on each route change so
  // coming back from /notifications shows the new count.
  useEffect(() => {
    if (!visible) return
    let cancelled = false
    const load = async () => {
      const cached = readCachedRole()
      const supabase = createClient()
      const { data } = await supabase.auth.getSession()
      const userId = data.session?.user.id ?? null
      // The role is read once per account in this tab, and again only where it can change
      // (T60); the unread count on every route change, so coming back from /notifications
      // shows the new number.
      const plan = rolePlan(cached, userId, pathname)
      const remembered = cachedAppMode(cached, userId)
      if (plan.use) { setKind(plan.use); setMode(remembered ?? null) }
      const [count, role, appMode] = userId
        ? await Promise.all([
          fetchUnreadNotificationCount(supabase, userId),
          // Which bar to draw (lib/role-home.ts decides the kind). RLS lets a person read
          // their own profile row only.
          plan.read
            ? supabase.from('profiles').select('onboarding_persona, role').eq('id', userId).maybeSingle()
              .then(({ data: row }) => row ? homeKind({ persona: row.onboarding_persona, role: row.role }) : null, () => plan.use)
            : plan.use,
          // Read on its own so a database without sql/122 (no column) still draws the role's bar.
          plan.read || remembered === undefined
            ? fetchMyAppMode(supabase, userId)
            : remembered,
        ])
        : [null, null, null] as const
      if (cancelled) return
      setUnread(count)
      setGuest(!userId)
      setKind(role)
      setMode(appMode)
      try {
        if (userId && role) window.sessionStorage.setItem(KIND_KEY, JSON.stringify({ userId, kind: role, mode: appMode }))
        else window.sessionStorage.removeItem(KIND_KEY)
      } catch { /* the bar still works without it */ }
    }
    // A badge must never be the reason navigation breaks.
    load().catch(() => { if (!cancelled) setUnread(null) })
    return () => { cancelled = true }
  }, [pathname, visible])

  // A switch on /me (AppModeSwitch) moves the bar at once, and is remembered for this tab.
  useEffect(() => {
    const onMode = (event: Event) => {
      const next = parseAppMode((event as CustomEvent<unknown>).detail)
      if (!next) return
      setMode(next)
      try {
        const saved = JSON.parse(readCachedRole() ?? 'null') as Record<string, unknown> | null
        if (saved) window.sessionStorage.setItem(KIND_KEY, JSON.stringify({ ...saved, mode: next }))
      } catch { /* the bar still follows without it */ }
    }
    window.addEventListener(APP_MODE_EVENT, onMode)
    return () => window.removeEventListener(APP_MODE_EVENT, onMode)
  }, [])

  const loading = phase === 'loading'
  const tabs = navItemsFor(kind, mode)
  const items = guest ? tabs.filter(item => item.id !== 'notifications' && item.id !== 'profile') : tabs
  const active = activeNavItem(pathname, items)
  const badge = unreadBadge(unread)
  // The training app's floating pill (owner, 4 Dec 2026); every other bar keeps its look.
  const pill = kind === 'athlete' && mode === 'training' ? ' is-pill' : ''
  const bellTab = unreadBadgeTab(items)

  return <>
    {/* On every page, the ones without a bar too (a session, the first try, signing in): a tap there loads as slowly.
        Always first in one shape, so it finishes its run when the bar comes or goes. */}
    <div className={`bds-route-progress${loading ? ' is-loading' : phase === 'done' ? ' is-done' : ''}`} aria-hidden="true" />
    <span className="sr-only" role="status" aria-live="polite">{loading ? t('loading') : ''}</span>
    {visible && guest !== null && <>
    {/* Holds the page's last line of content clear of the fixed bar, on exactly the routes
        that have one. It replaces the old blanket `body { padding-bottom: 80px }`. */}
    <div className={`bds-nav-spacer${pill}`} aria-hidden="true" />
    <nav className={`bds-nav${pill}`} aria-label={t('label')} aria-busy={loading}>
      {items.map(item => {
        const Icon = ICONS[item.id]
        const isActive = item.id === active
        const isPending = loading && pending?.href === item.href
        // Unread notifications: on their tab, or on the athlete's home, which holds the bell; in
        // training mode, which has neither, on the profile tab, where notifications are listed.
        const itemBadge = item.id === bellTab ? badge : null
        return <Link
          key={item.id}
          href={item.href}
          className={`bds-nav-item${isActive ? ' is-active' : ''}${isPending ? ' is-pending' : ''}`}
          aria-current={isActive ? 'page' : undefined}
          aria-label={itemBadge ? `${t(`items.${item.id}`)} · ${t('unread', { count: unread ?? 0 })}` : undefined}
        >
          <span className="bds-nav-icon">
            <Icon size={21} strokeWidth={isActive ? 2.4 : 1.9} aria-hidden="true" />
            {itemBadge && <span className="bds-nav-badge" aria-hidden="true">{itemBadge.text}</span>}
          </span>
          <span className="bds-nav-label">{t(`items.${item.id}`)}</span>
        </Link>
      })}
      {guest && pathname !== '/' && <Link href="/login" className="bds-nav-item">
        <span className="bds-nav-icon"><User size={21} aria-hidden="true" /></span>
        <span className="bds-nav-label">{home('login')}</span>
      </Link>}
    </nav>
    </>}
  </>
}
