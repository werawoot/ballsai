'use client'

import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { CalendarDays, Dumbbell, NotebookPen, Settings2, UsersRound } from 'lucide-react'
import { isPlainPrimaryClick } from '@/lib/site-nav'
import { TEAM_TABS, isTeamTab, type TeamTab } from '@/lib/team-tabs'

const ICONS = { events: CalendarDays, squad: UsersRound, plan: Dumbbell, notes: NotebookPen, manage: Settings2 }

// What a #hash of this page names: a part itself (#plan), or the part that holds a heading (#tp-join).
const hashTab = (hash: string): TeamTab | null => {
  const id = hash.slice(1)
  if (isTeamTab(id)) return id
  const part = id ? document.getElementById(id)?.closest<HTMLElement>('[data-part]')?.dataset.part : null
  return isTeamTab(part) ? part : null
}

// One part of the team page at a time, each one tap away (T85). Every part stays in the page, so a
// tap shows it at once with no request, and a half-written announcement or plan is still there when
// the coach comes back to it. The open part is kept after the # of the address, for a reload and the
// Back button. It is not put in the query: Next would then find that the next router.refresh() (every
// save) does not match the page it shows, and draw it again from the top (scripts/e2e/coach-flow.mjs).
// A link from elsewhere, and a tap before React has loaded, use ?tab=, which the server can answer.
export default function TeamTabs({ first, requests, parts }: {
  /** The part to open when the address names none (lib/team-tabs.ts). */
  first: TeamTab
  /** Athletes waiting for the coach's answer: a number on the players' tab. */
  requests: number
  parts: Record<TeamTab, ReactNode>
}) {
  const t = useTranslations('teamPage')
  const top = useRef<HTMLDivElement>(null)
  // As it was when the page opened: answering the last request must not move the coach to another
  // part, away from what the page says about the answer.
  const [opening] = useState(first)
  const [picked, setPicked] = useState<TeamTab | null>(null)
  const asked = useSearchParams().get('tab')
  const open = picked ?? (isTeamTab(asked) ? asked : opening)

  useLayoutEffect(() => {
    const read = () => setPicked(hashTab(window.location.hash))
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  // Every link to this same page, the tabs and the ones inside a part ("#tp-news"), opens its part here.
  const follow = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (!link || link.target || !isPlainPrimaryClick(event)) return
    const to = new URL(link.href)
    const tab = to.origin + to.pathname === window.location.origin + window.location.pathname ? hashTab(to.hash) ?? to.searchParams.get('tab') : null
    if (!isTeamTab(tab)) return
    event.preventDefault()
    window.history.replaceState(null, '', to.hash || `#${tab}`)
    // The part is shown first, then scrolled: to the heading the link names, or, from far down a long part, to the top of the next.
    flushSync(() => setPicked(tab))
    if (to.hash) document.getElementById(to.hash.slice(1))?.scrollIntoView()
    else if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView()
  }

  return <div className="tp-parts" ref={top} onClick={follow}>
    <nav className="tp-tabs" aria-label={t('tabsLabel')}>
      {TEAM_TABS.map(tab => {
        const Icon = ICONS[tab]
        return <a key={tab} href={`?tab=${tab}`} data-no-progress aria-current={tab === open ? 'page' : undefined} className={tab === open ? 'is-on' : undefined}>
          <Icon size={20} aria-hidden="true" />{t(`tabs.${tab}`)}
          {tab === 'squad' && requests > 0 && <span className="tp-tab-count"><span className="sr-only">{t('tabRequests')} </span>{requests}</span>}
        </a>
      })}
    </nav>
    {TEAM_TABS.map(tab => <div className="tp-part" data-part={tab} hidden={tab !== open} key={tab}>{parts[tab]}</div>)}
  </div>
}
