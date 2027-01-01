import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight, Dumbbell, MapPin, type LucideIcon } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { eventTimeParts } from '@/lib/team-events'
import UnsavedSession from './UnsavedSession'
import './role-today.css'

// What the day of a guardian (GuardianToday.tsx) and of a coach (CoachToday.tsx) share (owner, 1 Jan 2027, the
// approved pictures): today's date over one line on how the day stands, then cards, the first with the one main button.

/** The person's own programmes, when they train too: the sessions this phone still holds, and the way to them. */
export type OwnTraining = { userId: string; today: string; titles: Record<string, string> } | null

export async function RoleTodayPage({ now, title, lead, own, children }: { now: number; title: ReactNode; lead: ReactNode; own: OwnTraining; children: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations('roleToday'), getLocale()])
  const date = new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Bangkok' }).format(new Date(now))
  return <GlassPage className="rt" header={<PageHeader />} kicker={date} title={title} lead={lead}>
    {own && <UnsavedSession userId={own.userId} today={own.today} titles={own.titles} />}
    {children}
    {own && <section className="gp-card rt-rows"><RowLink href="/training?tab=mine" icon={Dumbbell} title={t('ownTraining')} hint={t('ownTrainingHint')} /></section>}
  </GlassPage>
}

/** The day could not be read: said, with the way to try again. */
export async function TodayFailed({ now, title, own = null }: { now: number; title?: string; own?: OwnTraining }) {
  const [t, td] = await Promise.all([getTranslations('roleToday'), getTranslations('todayPage')])
  return <RoleTodayPage now={now} title={title ?? td('metaTitle')} lead="" own={own}>
    <p role="alert" className="gp-alert">{t('failed')}</p>
    {/* A whole new load, not a tap inside the app, which may answer from what it has. */}
    <a href="/today" className="ui-btn ui-btn-primary">{t('retry')}</a>
  </RoleTodayPage>
}

/** When a session is, in words: "today · 17:00", or its weekday and date. */
export async function sessionWhen() {
  const [t, te] = await Promise.all([getTranslations('roleToday'), getTranslations('teamEvents')])
  return (iso: string, today: boolean) => {
    const at = eventTimeParts(iso)
    return today ? t('todayAt', { time: at.time }) : t('when', { weekday: te(`weekdays.${at.weekday}`), day: at.day, month: at.month, time: at.time })
  }
}

export async function EventHead({ event, team, today }: { event: { title: string; starts_at: string; location: string | null }; team: string; today: boolean }) {
  const [t, te] = await Promise.all([getTranslations('roleToday'), getTranslations('teamEvents')])
  const at = eventTimeParts(event.starts_at)
  return <div className="rt-event">
    <time className="rt-time" dateTime={event.starts_at}>{at.time}<small>{t('time')}</small></time>
    <div>
      <b>{event.title}{!today && ` · ${t('day', { weekday: te(`weekdays.${at.weekday}`), day: at.day, month: at.month })}`}</b>
      <small>{team}</small>
      {event.location && <small><MapPin size={14} aria-hidden="true" /> {event.location}</small>}
    </div>
  </div>
}

export function RowLink({ href, icon: Icon, title, hint, badge, waits = false }: { href?: string; icon: LucideIcon; title: string; hint: string; badge?: string; waits?: boolean }) {
  const body = <>
    <span className={`rt-icon${waits ? ' is-waiting' : ''}`}><Icon size={20} aria-hidden="true" /></span>
    <span className="rt-text"><b>{title}{badge && <em>{badge}</em>}</b><small>{hint}</small></span>
    {href && <ChevronRight size={18} aria-hidden="true" />}
  </>
  return href ? <Link className="rt-row" href={href}>{body}</Link> : <div className="rt-row">{body}</div>
}
