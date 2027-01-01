import Link from 'next/link'
import { BookOpen, CalendarDays, CalendarPlus, ChevronRight, ClipboardCheck, LayoutDashboard, Megaphone, UserPlus, UsersRound } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { dayPart, remindedLately } from '@/lib/role-today'
import { REQUESTS_READ, UNMARKED_READ, type CoachDay } from '@/lib/role-today-data'
import { teamInviteHref } from '@/lib/team-tabs'
import { EventHead, RoleTodayPage, RowLink, sessionWhen, type OwnTraining } from './RoleToday'
import RemindButton from './RemindButton'

const eventsOf = (teamId: string) => `/team-members/${encodeURIComponent(teamId)}?tab=events`

export default async function CoachToday({ day, now, own }: { day: CoachDay; now: number; own: OwnTraining }) {
  const [t, tc, when] = await Promise.all([getTranslations('roleToday'), getTranslations('roleToday.coach'), sessionWhen()])
  if (day.state === 'failed') return <RoleTodayPage now={now} title={tc('titleFailed')} lead="" own={own}>
    <p role="alert" className="gp-alert">{t('failed')}</p>
    <a href="/today" className="ui-btn ui-btn-primary">{t('retry')}</a>
  </RoleTodayPage>

  const staffInvite = day.staffInvites > 0 && <RowLink href="/team-members" icon={UsersRound} title={tc('staffInvite')} hint={tc('staffInviteHint')} waits />
  if (day.state === 'noTeam') return <RoleTodayPage now={now} title={tc('start.title')} lead={tc('start.lead')} own={own}>
    <Link href="/team-members#create" className="ui-btn ui-btn-primary">{tc('start.cta')}</Link>
    {staffInvite && <section className="gp-card rt-rows">{staffInvite}</section>}
    <section className="gp-card rt-rows">
      <h2 className="gp-title">{t('meanwhile')}</h2>
      <RowLink href="/match-plan" icon={LayoutDashboard} title={tc('board')} hint={tc('boardHint')} />
      <RowLink href="/training/drills" icon={BookOpen} title={tc('drills')} hint={tc('drillsHint')} />
    </section>
  </RoleTodayPage>

  const { focus, teams } = day
  const tasks = day.requests.length + (day.unmarked.length > 0 ? 1 : 0) + (day.staffInvites > 0 ? 1 : 0)
  const team = focus?.team ?? (teams.length === 1 ? teams[0] : null)
  const teamPage = team ? eventsOf(team.id) : '/team-members'
  const title = !focus?.today ? tc('titleNone')
    : focus.started ? tc(`titleStarted.${focus.event.kind}`)
    : tc(`title.${focus.event.kind}`, { part: t(`part.${dayPart(focus.event.starts_at)}`) })
  const lead = day.empty ? tc('leadNoMembers') : !focus?.today ? (tasks > 0 ? tc('leadTasks', { count: tasks }) : tc('leadClear'))
    : focus.members === 0 ? tc('leadNoMembers')
    : focus.started ? (focus.present === null ? tc('leadUnmarked') : tc('leadMarked', { count: focus.present }))
    : focus.counts.waiting > 0 ? tc('leadWaiting', { waiting: focus.counts.waiting, members: focus.members }) : tc('leadAnswered')
  const teamName = new Map(teams.map(item => [item.id, item.name]))
  const href = focus && { invite: teamInviteHref(focus.team.id), attendance: eventsOf(focus.team.id), plan: '/match-plan', open: eventsOf(focus.team.id), remind: '' }[focus.action]

  return <RoleTodayPage now={now} title={title} lead={lead} own={own}>
    {focus && <section className="gp-card gp-stack">
      {!focus.today && <h2 className="gp-title">{tc('nextTitle')}</h2>}
      <EventHead event={focus.event} team={focus.team.name} today={focus.today} />
      {focus.members > 0 && <>
        <div className="rt-bar" aria-hidden="true">{(['yes', 'no', 'waiting'] as const).map(key => focus.counts[key] > 0 && <i key={key} className={`is-${key}`} style={{ flexGrow: focus.counts[key] }} />)}</div>
        <dl className="rt-counts">{(['yes', 'no', 'waiting'] as const).map(key => <div key={key} className={`is-${key}`}><dt>{tc(key)}</dt><dd>{focus.counts[key]}</dd></div>)}</dl>
      </>}
      {focus.action === 'remind'
        ? <RemindButton key={focus.event.id} eventId={focus.event.id} label={tc('remind', { count: focus.counts.waiting })} />
        : <Link href={href!} className="ui-btn ui-btn-primary">{tc(focus.action)}<ChevronRight size={18} aria-hidden="true" /></Link>}
      {focus.today && !focus.started && focus.counts.waiting > 0 && remindedLately(focus.event, now) && <p className="gp-muted">{tc('remindedLately')}</p>}
      {(focus.action === 'remind' || focus.action === 'plan') && <Link href={teamPage} className="rt-link">{tc('answers')}<ChevronRight size={17} aria-hidden="true" /></Link>}
    </section>}

    {!focus && <section className="gp-card gp-stack">
      <h2 className="gp-title">{tc(day.empty ? 'emptyTitle' : 'noNext')}</h2>
      <p className="gp-muted">{tc(day.empty ? 'emptyHint' : 'noNextHint')}</p>
      {day.empty
        ? <Link href={teamInviteHref(day.empty.id)} className="ui-btn ui-btn-primary"><UserPlus size={18} aria-hidden="true" />{tc('invite')}</Link>
        : <Link href={teamPage} className="ui-btn ui-btn-primary"><CalendarPlus size={18} aria-hidden="true" />{tc('create')}</Link>}
    </section>}

    {day.others.length > 0 && <section className="gp-card rt-rows">
      <h2 className="gp-title">{tc('others')}</h2>
      {day.others.map(event => <RowLink key={event.id} href={eventsOf(event.team_id)} icon={CalendarDays} title={`${when(event.starts_at, true)} · ${event.title}`} hint={teamName.get(event.team_id) ?? ''} />)}
    </section>}

    {tasks > 0 && <section className="gp-card rt-rows">
      <h2 className="gp-title">{tc('tasks')}<span className="rt-count">{tasks}</span></h2>
      {day.requests.map(item => <RowLink key={item.team.id} href={`/team-members/${encodeURIComponent(item.team.id)}?tab=squad#tp-requests`} icon={UserPlus} title={tc('requests', { count: item.count }) + (item.count === REQUESTS_READ ? '+' : '')} hint={tc('requestsHint', { team: item.team.name })} waits />)}
      {/* Several sessions are one row: the newest is the one a coach still remembers. */}
      {day.unmarked[0] && <RowLink href={eventsOf(day.unmarked[0].team_id)} icon={ClipboardCheck} title={tc('unmarked', { count: day.unmarked.length }) + (day.unmarked.length === UNMARKED_READ ? '+' : '')} hint={`${day.unmarked[0].title} · ${when(day.unmarked[0].starts_at, false)}`} waits />}
      {staffInvite}
    </section>}

    {!focus?.today && !day.empty && <section className="gp-card rt-rows">
      <h2 className="gp-title">{tc('else')}</h2>
      {focus && <RowLink href={teamPage} icon={CalendarPlus} title={tc('create')} hint={tc('createHint')} />}
      <RowLink href={team ? `${teamPage}#tp-news` : teamPage} icon={Megaphone} title={tc('news')} hint={tc('newsHint')} />
    </section>}
  </RoleTodayPage>
}
