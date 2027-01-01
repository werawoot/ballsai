import Link from 'next/link'
import Image from 'next/image'
import { getLocale, getTranslations } from 'next-intl/server'
import { ArrowRight, Banknote, Building2, Calendar, ChevronRight, CircleDot, ListOrdered, MapPin, SearchX, Users } from 'lucide-react'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { sampleTournaments, showDemoData } from '@/lib/sample-data'
import { bangkokToday } from '@/lib/public-tournaments'
import { tournamentCover } from '@/lib/tournament-cover'
import { isOpenForTeams, tournamentCountdown, tournamentDateRange, tournamentDayBox, tournamentFee, type TournamentCountdown } from '@/lib/tournament-dates'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { provinceName } from '@/lib/thai-provinces'
import type { Locale } from '@/i18n/config'
import PageHeader from '@/components/PageHeader'
import TeamStep from './TeamStep'
import PaymentStep from './PaymentStep'
import { pickTeamPayments } from '@/lib/team-approval'
import { logServerError } from '@/lib/monitoring'
import ShareButton from './ShareButton'
import '../../glass.css'
import '../../glass-page.css'
import '../tournaments.css'

// One tournament in the light glass design (ADR-014): a stadium head with what, when,
// where and how much, and a glass panel with the countdown and the one way in (for its organizer, their tools); below, the
// overview, how to enter and the venue. On a phone the way in also sits at the thumb.
// The two steps below use the working pages' glass (app/glass-page.css). Entering a team is
// ?step=team; paying for a team already entered is ?teamId=… (the link /team-members gives once the roster is ready).
// The database has the last word on everything the buttons offer: who may enter, whether
// it is still open or full, and who may see a team.

type Tournament = {
  id: string
  name: string
  description: string | null
  location: string | null
  start_date: string
  end_date: string | null
  fee: number
  max_teams: number | null
  promptpay: string | null
  status: string | null
  fixtures_published_at?: string | null
  sport?: unknown
  organizer_id?: string | null
}

export default async function TournamentPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string; teamId?: string }> }) {
  const [{ id }, searchParams] = await Promise.all([props.params, props.searchParams])
  const supabase = await createServerSupabaseClient()
  // "Organized by" (ADR-013, sql/89): the organization and province of an approved request;
  // nothing for a draft, for an organizer from before requests, or before sql/89 is applied.
  const [{ data }, { data: { user } }, organizers, t, list, cover, locale] = await Promise.all([
    supabase.from('tournaments').select('*').eq('id', id).maybeSingle(),
    supabase.auth.getUser(),
    supabase.rpc('public_tournament_organizers', { p_tournament_ids: [id] }),
    getTranslations('tournament'),
    getTranslations('tournaments'),
    getTranslations('tournamentCover'),
    getLocale(),
  ])
  const tournament = (data ?? (showDemoData ? sampleTournaments.find(item => item.id === id) : null)) as Tournament | null

  if (!tournament) {
    return <main className="bds-page tn-page tn-missing gl gl-scene" style={glassSceneStyle(null)}>
      <PageHeader back={{ href: '/tournaments', label: t('back') }} />
      <div className="tn-wrap"><div className="tn-empty gl-card" role="status">
        <SearchX size={40} strokeWidth={1.4} aria-hidden="true" />
        <h1 className="ui-h2">{t('notFound')}</h1>
        <p className="tn-empty-hint">{t('notFoundHint')}</p>
      </div></div>
    </main>
  }

  const organizer = (organizers.data as Array<{ org_name: string; province: string }> | null)?.[0] ?? null
  const today = bangkokToday()
  const finished = (tournament.end_date ?? tournament.start_date) < today
  const live = !finished && tournament.start_date < today
  const open = isOpenForTeams(tournament, today)
  const mine = Boolean(user && tournament.organizer_id === user.id)
  const fee = tournamentFee(tournament.fee)
  const box = tournamentDayBox(locale, tournament.start_date)
  const summary = { ...box, name: tournament.name, line: [tournament.location, fee ? `${fee} ${t('perTeam')}` : t('free')].filter(Boolean).join(' · ') }
  const back = { href: '/tournaments', label: t('back') }
  const self = { href: `/tournaments/${tournament.id}`, label: tournament.name }

  if (searchParams.teamId) {
    // RLS lets the team's creator, the organizer and admins read it; anyone else sees no name.
    // The coach reads their own payments (RLS); the open one, else the latest rejected (sql/105).
    const [{ data: team }, { data: paymentRows, error: paymentError }] = await Promise.all([
      supabase.from('teams').select('name, status').eq('id', searchParams.teamId).maybeSingle(),
      supabase.from('payments').select('team_id, status, rejection_reason, created_at').eq('team_id', searchParams.teamId)
        .order('created_at', { ascending: false }).limit(20),
    ])
    // Before sql/105 the rejection columns do not exist; the page then offers the upload as before.
    if (paymentError) logServerError({ event: 'payment_step_payments_failed', route: '/tournaments/[id]', metadata: { teamId: searchParams.teamId, code: paymentError.code ?? null }, error: paymentError })
    const latest = pickTeamPayments((paymentRows ?? []) as Array<{ team_id: string; status: string; rejection_reason: string | null; created_at: string }>)[searchParams.teamId]
    const payment = latest ? { status: latest.status, reason: latest.rejection_reason } : null
    return <main className="bds-page tn-page tn-detail tn-step gl gl-scene is-quiet gp" style={glassSceneStyle(null)}>
      <PageHeader back={self} />
      <PaymentStep fee={fee} promptpay={tournament.promptpay?.trim() || null} summary={summary} teamId={searchParams.teamId} teamName={team?.name ?? null} teamStatus={team?.status ?? null} tournamentId={tournament.id} payment={payment} />
    </main>
  }

  if (searchParams.step === 'team' && open && !mine) {
    return <main className="bds-page tn-page tn-detail tn-step gl gl-scene is-quiet gp" style={glassSceneStyle(null)}>
      <PageHeader back={self} />
      <TeamStep free={!fee} summary={summary} tournamentId={tournament.id} />
    </main>
  }

  const heading = tournamentCover(tournament)
  const countdown = finished ? null : tournamentCountdown(today, tournament.start_date)
  const countdownText = (value: TournamentCountdown) =>
    value.kind === 'days' ? list('countdownDays', { count: value.count })
      : value.kind === 'today' ? list('countdownToday')
        : value.kind === 'tomorrow' ? list('countdownTomorrow') : list('live')
  const dates = tournamentDateRange(locale, tournament.start_date, tournament.end_date)
  const teams = Number(tournament.max_teams) > 0 ? Number(tournament.max_teams) : null
  const statusLabel = finished ? t('finished') : heading.status ? cover(`status.${heading.status}`) : null
  // The page's one main button. Its organizer goes to what comes next for them: a draft's form, the teams, or the
  // results once it is over; anyone else enters a team while it is open.
  const manageHref = tournament.status === 'draft' ? `/dashboard/tournaments/${tournament.id}/edit`
    : finished ? `/dashboard/results?tournament=${tournament.id}` : `/dashboard/tournaments/${tournament.id}/teams`
  const action = mine ? { href: manageHref, label: t('manage') }
    : open ? { href: `/tournaments/${tournament.id}?step=team`, label: fee ? t('register', { fee }) : t('registerFree') } : null
  const fixturesHref = `/tournaments/${tournament.id}/fixtures`
  // A map search for the venue the organizer typed: a link out, no embedded map.
  const mapHref = heading.venue ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(heading.venue)}` : null
  return (
    <main className="bds-page tn-page tn-detail tn-glass gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.tournament)}>
      <PageHeader back={back} />
      <div className="tn-stadium gl-on-photo">
        {heading.kind === 'photo' && <span className="tn-hero-photo"><Image alt={cover('photoAlt', { venue: heading.venue ?? '' })} fill sizes="100vw" src={heading.src} unoptimized /></span>}
        <div className="tn-d-head">
          <div className="tn-d-intro">
            <nav className="tn-d-crumbs" aria-label={t('back')}>
              <Link href="/tournaments">{t('back')}</Link>
              <ChevronRight size={14} aria-hidden="true" />
              <span aria-current="page">{tournament.name}</span>
            </nav>
            <h1 className="tn-d-title">{tournament.name}</h1>
            <p className="tn-d-chips">
              {statusLabel && <span className={`gl-status ${!finished && heading.status === 'open' ? 'is-open' : 'is-muted'}`}>{statusLabel}</span>}
              {live && <span className="gl-status is-live">{t('live')}</span>}
              {heading.sport && <span className="gl-status is-muted">{cover(`sport.${heading.sport}`)}</span>}
            </p>
            <ul className="tn-d-meta">
              <li><Calendar size={18} aria-hidden="true" /><span>{dates}</span></li>
              {heading.venue && <li><MapPin size={18} aria-hidden="true" /><span>{heading.venue}</span></li>}
              <li className="gl-num"><Banknote size={18} aria-hidden="true" /><span>{fee ? `${fee} ${t('perTeam')}` : t('free')}</span></li>
              {teams && <li className="gl-num"><Users size={18} aria-hidden="true" /><span>{t('maxTeams')} {teams} {t('teams')}</span></li>}
              {organizer && <li><Building2 size={18} aria-hidden="true" /><span>{t('organizedBy', { org: organizer.org_name, province: provinceName(organizer.province, locale as Locale) })}</span></li>}
            </ul>
          </div>
          <aside className="tn-d-cta gl-panel" aria-label={action?.label ?? t('factStatus')}>
            {countdown && <div className="tn-d-count"><small>{t('startsIn')}</small><b className={`gl-num${countdown.kind === 'live' ? ' is-live' : ''}`}>{countdownText(countdown)}</b></div>}
            {!open && <p className="tn-d-closed" role="status">{finished ? t('finished') : tournament.status === 'draft' ? t('draft') : t('closed')}</p>}
            {action && <Link className="gl-btn gl-btn-primary tn-d-register" href={action.href}>{action.label}<ArrowRight size={18} aria-hidden="true" /></Link>}
            <div className="tn-d-cta-row">
              <ShareButton title={tournament.name} label={t('share')} copiedLabel={t('shareCopied')} />
              <Link className="gl-btn gl-btn-secondary tn-d-fixtures" href={fixturesHref}><ListOrdered size={18} aria-hidden="true" />{t('fixturesTab')}</Link>
            </div>
          </aside>
        </div>
      </div>

      <div className="tn-wrap">
        <div className="tn-board gl-card">
          <nav className="tn-d-tabs" aria-label={t('sectionsLabel')}>
            <a className="is-on" href="#tn-overview">{t('overviewTab')}</a>
            {!finished && <a href="#tn-how">{t('howTab')}</a>}
            <Link href={fixturesHref}>{t('fixturesTab')}</Link>
            <a href="#tn-venue">{t('venueTab')}</a>
          </nav>

          <div className="tn-d-grid">
            <div className="tn-d-main">
              <section className="tn-d-section" id="tn-overview">
                <h2>{t('about')}</h2>
                {tournament.description?.trim()
                  ? <p className="tn-desc">{tournament.description.trim()}</p>
                  : <p className="tn-d-muted">{t('overviewEmpty')}</p>}
                <dl className="tn-d-facts">
                  <div><Calendar size={20} aria-hidden="true" /><dt>{t('factDates')}</dt><dd>{dates}</dd></div>
                  <div><MapPin size={20} aria-hidden="true" /><dt>{t('factVenue')}</dt><dd>{heading.venue ?? '—'}</dd></div>
                  <div><Banknote size={20} aria-hidden="true" /><dt>{t('fee')}</dt><dd className="gl-num">{fee ? `${fee} ${t('perTeam')}` : t('free')}</dd></div>
                  <div><Users size={20} aria-hidden="true" /><dt>{t('maxTeams')}</dt><dd className="gl-num">{teams ? `${teams} ${t('teams')}` : '—'}</dd></div>
                  <div><CircleDot size={20} aria-hidden="true" /><dt>{t('factStatus')}</dt><dd>{statusLabel ?? '—'}</dd></div>
                  <div><ListOrdered size={20} aria-hidden="true" /><dt>{t('factFixtures')}</dt><dd>{tournament.fixtures_published_at ? t('fixturesPublished') : t('fixturesNotYet')}</dd></div>
                </dl>
              </section>

              {!finished && <section className="tn-d-section" id="tn-how">
                <h2>{t('howTitle')}</h2>
                <ol className="tn-d-steps">
                  {(['team', 'invite', fee ? 'submit' : 'submitFree'] as const).map((step, index) => <li key={step}><i>{index + 1}</i><div><b>{t(`how.${step}.title`)}</b><small>{t(`how.${step}.text`)}</small></div></li>)}
                </ol>
              </section>}
            </div>

            <div className="tn-d-side">
              <section className="tn-d-card gl-card gl-reveal" id="tn-venue">
                <h2>{t('venueTitle')}</h2>
                <p className="tn-d-venue"><MapPin size={18} aria-hidden="true" /><span>{heading.venue ?? t('noVenue')}</span></p>
                {mapHref && <a className="gl-btn gl-btn-secondary tn-d-map" href={mapHref} target="_blank" rel="noopener noreferrer">{t('openMap')}<ArrowRight size={16} aria-hidden="true" /></a>}
              </section>
              <Link className="tn-d-card gl-card gl-reveal tn-d-linkcard" href={fixturesHref}>
                <span className="tn-link-icon"><ListOrdered size={20} aria-hidden="true" /></span>
                <span className="tn-link-text"><b>{t('fixturesTitle')}</b><small>{tournament.fixtures_published_at ? t('fixturesPublished') : t('fixturesNotYet')}</small></span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
              {!finished && <p className="tn-d-card gl-card tn-d-athlete">{t('athleteHint')} <Link href="/team-members">{t('athleteLink')}</Link></p>}
            </div>
          </div>
        </div>
      </div>

      {/* On a phone the main button also sits at the thumb; a closed tournament says so in the head. */}
      {action && <div className="tn-dock tn-d-dock"><div className="tn-dock-inner">
        <Link className="gl-btn gl-btn-primary" href={action.href}>{action.label}</Link>
      </div></div>}
    </main>
  )
}
