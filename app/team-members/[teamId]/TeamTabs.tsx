'use client'

import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { CalendarDays, Dumbbell, NotebookPen, Settings2, UsersRound } from 'lucide-react'
import { isPlainPrimaryClick } from '@/lib/site-nav'
import { TEAM_TABS, isTeamTab, type TeamTab } from '@/lib/team-tabs'

const ICONS = { events: CalendarDays, squad: UsersRound, plan: Dumbbell, notes: NotebookPen, manage: Settings2 }

// One part of the team page at a time, each one tap away (T85). Every part stays in the page, so a
// tap shows it at once with no request, and a half-written announcement or plan is still there when
// the coach comes back to it. The address holds the open part (?tab=), so a reload, a shared link
// and the page before React has loaded all open the same one.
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
  const asked = useSearchParams().get('tab')
  const open = isTeamTab(asked) ? asked : opening

  const pick = (event: MouseEvent, tab: TeamTab) => {
    if (!isPlainPrimaryClick(event)) return
    event.preventDefault()
    window.history.replaceState(null, '', `?tab=${tab}`)
    // From far down a long part, the next one starts at its top.
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView()
  }

  return <div className="tp-parts" ref={top}>
    <nav className="tp-tabs" aria-label={t('tabsLabel')}>
      {TEAM_TABS.map(tab => {
        const Icon = ICONS[tab]
        return <a key={tab} href={`?tab=${tab}`} data-no-progress aria-current={tab === open ? 'page' : undefined} className={tab === open ? 'is-on' : undefined} onClick={event => pick(event, tab)}>
          <Icon size={20} aria-hidden="true" />{t(`tabs.${tab}`)}
          {tab === 'squad' && requests > 0 && <span className="tp-tab-count"><span className="sr-only">{t('tabRequests')} </span>{requests}</span>}
        </a>
      })}
    </nav>
    {TEAM_TABS.map(tab => <div className="tp-part" data-part={tab} hidden={tab !== open} key={tab}>{parts[tab]}</div>)}
  </div>
}
