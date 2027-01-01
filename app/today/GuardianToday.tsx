import Link from 'next/link'
import { CalendarDays, Check, ChevronRight, ClipboardList, Dumbbell, HeartHandshake, Megaphone, UsersRound } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { thaiDate } from '@/lib/athlete-private'
import { dayPart, type ChildToday } from '@/lib/role-today'
import type { GuardianDay } from '@/lib/role-today-data'
import { eventTimeParts } from '@/lib/team-events'
import { say } from '@/lib/training/content'
import { addDays } from '@/lib/training/schedule'
import { EventHead, RoleTodayPage, RowLink, TodayFailed, sessionWhen, type OwnTraining } from './RoleToday'
import AnswerCard from './AnswerCard'

// Rows of "next": a few, since the whole list is on /guardian.
const NEXT_SHOWN = 3
const progressOf = (childId: string) => `/guardian/${encodeURIComponent(childId)}/progress`

export default async function GuardianToday({ day, now, own }: { day: GuardianDay; now: number; own: OwnTraining }) {
  const [t, tg, td, te, when, locale] = await Promise.all([getTranslations('roleToday'), getTranslations('roleToday.guardian'), getTranslations('todayPage.days'), getTranslations('teamEvents'), sessionWhen(), getLocale()])
  if (day.state === 'failed') return <TodayFailed now={now} title={tg('titleMany')} own={own} />
  if (day.state === 'noChild') {
    const step = day.asked ? 'waiting' : 'start'
    return <RoleTodayPage now={now} title={tg(`${step}.title`)} lead={tg(`${step}.lead`)} own={own}>
      <Link href="/guardian" className="ui-btn ui-btn-primary"><HeartHandshake size={18} aria-hidden="true" />{tg(`${step}.cta`)}</Link>
      <section className="gp-card rt-rows">
        <h2 className="gp-title">{t('meanwhile')}</h2>
        <RowLink href="/training?tab=programs" icon={Dumbbell} title={tg('programmes')} hint={tg('programmesHint')} />
        <RowLink href="/tournaments" icon={ClipboardList} title={tg('tournaments')} hint={tg('tournamentsHint')} />
      </section>
    </RoleTodayPage>
  }

  const { children, asks, next, news } = day
  const today = thaiDate(new Date(now)), many = children.length > 1
  const ask = asks[0]
  // Without the team's sessions nobody knows that the day is free: then it is not called so.
  const days = day.days.map((state): typeof state => day.teamFailed && state !== 'trained' && state !== 'planned' ? 'unavailable' : state)
  const nameOf = (event: { athlete_id: string; athlete_name: string }) => children.find(child => child.id === event.athlete_id)?.name ?? event.athlete_name
  const isToday = (iso: string) => thaiDate(new Date(iso)) === today
  const dayName = (date: string) => {
    if (date === addDays(today, 1)) return t('tomorrow')
    const at = eventTimeParts(`${date}T00:00:00+07:00`)
    return t('day', { weekday: te(`weekdays.${at.weekday}`), day: at.day, month: at.month })
  }

  const weekOf = (child: ChildToday, index: number) => {
    const { summary, week } = child
    const words = summary.state === 'unavailable' ? tg('unavailable')
      : summary.state === 'noProgramme' ? tg('noProgramme')
      : summary.state === 'ended' ? tg('ended')
      : summary.week ? tg('week', summary.week) : tg('weekNone')
    const trains = summary.state !== 'noProgramme' && summary.state !== 'unavailable' && summary.state !== 'ended'
    return <section className="gp-card gp-stack" key={child.id}>
      {many && <h2 className="gp-title">{tg(`title.${days[index]}`, { name: child.name })}</h2>}
      {!many ? <h2 className="gp-title">{words}</h2> : (days[index] !== 'noProgramme' && days[index] !== 'ended') && <p className="rt-week-words">{words}</p>}
      {trains && <>
        <ol className="rt-week">{week.map(item => <li key={item.date} className={`${item.done ? 'is-done' : item.planned ? 'is-planned' : ''}${item.isToday ? ' is-today' : ''}`} aria-current={item.isToday ? 'date' : undefined}>
          <i>{item.done && <Check size={16} strokeWidth={3} aria-hidden="true" />}</i>{td(`d${item.weekday}` as 'd0')}<span className="sr-only"> {tg(item.done ? 'dayDone' : item.planned ? 'dayPlanned' : 'dayRest')}</span>
        </li>)}</ol>
        <p className="gp-muted">{tg('source', { name: child.name })}</p>
      </>}
      {(summary.state === 'noProgramme' || summary.state === 'ended') && <p className="gp-muted">{tg('noProgrammeHint')}</p>}
      {/* One main button: the answer, when one is asked for; else the first child's progress. */}
      {!ask && index === 0
        ? <Link href={progressOf(child.id)} className="ui-btn ui-btn-primary">{tg('progress')}<ChevronRight size={18} aria-hidden="true" /></Link>
        : <Link href={progressOf(child.id)} className="rt-link">{tg('progress')}{many && <span className="sr-only"> {child.name}</span>}<ChevronRight size={17} aria-hidden="true" /></Link>}
    </section>
  }

  return <RoleTodayPage now={now} own={own}
    title={many ? tg('titleMany') : tg(`title.${days[0]}`, { name: children[0].name })}
    lead={day.teamFailed ? tg('leadTeamFailed')
      : ask && asks.length === 1 && isToday(ask.starts_at) ? tg(!many && days[0] === 'trained' ? 'leadAskLeft' : 'leadAskToday', { part: t(`part.${dayPart(ask.starts_at)}`) })
      : ask ? tg('leadAsk', { count: asks.length }) : !many && days[0] === 'planned' ? tg('leadPlanned') : tg('leadNone')}>
    {day.teamFailed && <p role="alert" className="gp-alert">{tg('teamFailed')}</p>}
    {/* Always in its place, so what was answered is still said once the card has gone to the next session. */}
    <AnswerCard ask={ask ? { eventId: ask.event_id, athleteId: ask.athlete_id, name: nameOf(ask), session: ask.title } : null}>
      {ask && <EventHead event={ask} team={ask.team_name} today={isToday(ask.starts_at)} />}
    </AnswerCard>
    {children.map(weekOf)}
    {day.more > 0 && <section className="gp-card rt-rows"><RowLink href="/guardian" icon={UsersRound} title={tg('more', { count: day.more })} hint={tg('progress')} /></section>}
    {news && <section className="gp-card rt-rows"><RowLink href="/guardian#me-news" icon={Megaphone} title={tg('news')} badge={news.unread ? tg('newsNew') : undefined} hint={many ? `${news.team_name} · ${news.body}` : news.body} /></section>}
    {next.length > 0 && <section className="gp-card rt-rows">
      <h2 className="gp-title">{tg('next')}</h2>
      {next.slice(0, NEXT_SHOWN).map(item => item.type === 'training'
        ? <RowLink key={item.date} icon={Dumbbell} title={tg('nextTraining', { when: dayName(item.date) })} hint={tg('nextTrainingHint', { title: say(item.program.title, locale), minutes: item.program.minutes })} />
        : <RowLink key={`${item.event.event_id}-${item.event.athlete_id}`} href="/guardian#me-events" icon={CalendarDays} title={`${when(item.event.starts_at, isToday(item.event.starts_at))} · ${item.event.title}`} hint={tg(many ? 'answeredOf' : 'answered', { name: nameOf(item.event), answer: te(item.event.answer ?? 'yes') })} />)}
      {next.length > NEXT_SHOWN && <Link href="/guardian#me-events" className="rt-link">{tg('allNext')}<ChevronRight size={17} aria-hidden="true" /></Link>}
    </section>}
  </RoleTodayPage>
}
