import type { Metadata } from 'next'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { ArrowRight, BarChart3, CalendarDays, ClipboardList, Crown, IdCard, MapPin, Plus, Search, Trophy, Users, UserSearch } from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import HomeCardRing, { type RingCard } from '../HomeCardRing'
import { isSampleId, samplePlayerRanks, sampleTournaments, showDemoData } from '@/lib/sample-data'
import { getPublicOpenTournaments, getPublicPlatformCounts, getPublicRankings } from '@/lib/public-data'
import { bangkokToday } from '@/lib/public-tournaments'
import { homeStatsVisible, sportOpenCount } from '@/lib/home-stats'
import { BACKDROP, coverDetailFor, STADIUM } from '@/lib/stock-photos'
import { tournamentCountdown, tournamentDateRange, tournamentDayBox, tournamentFee } from '@/lib/tournament-dates'
import { provinceName } from '@/lib/thai-provinces'
import { ACTIVE_SEASON, ACTIVE_SPORT } from '@/lib/season'
import '../glass.css'
import '../home-glass.css'

// "เตรียมออกไปแข่งขัน" (owner, 9 Dec 2026): the competition side of DOENSAI, out of the home
// page so the home page is the training app alone. It is what the home page used to show below
// its headline: the next tournament, the platform numbers (once worth showing, lib/home-stats.ts),
// open tournaments, the top of the skill ranking and what the competition side does. Everything
// shown is a real row; demo rows only when NEXT_PUBLIC_SHOW_DEMO_DATA is true (AGENTS.md rule 5).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('competePage')
  return { title: t('metaTitle') }
}

type Tournament = { id: string; name: string; location: string | null; start_date: string; end_date?: string | null; fee: number; max_teams?: number | null; status: string | null }
type Rank = { id: string; player_name: string; team?: string | null; province?: string | null; position?: string | null; pts: number }

// Line icons for the sport chips, drawn here: no icon set has all five balls.
const SPORT_ICONS: Record<string, React.ReactNode> = {
  football: <><circle cx="12" cy="12" r="9" /><path d="m12 7 4 3-1.5 4.5h-5L8 10Z" /><path d="M12 3v4M16 10l4.5-1.5M14.5 14.5 17 19M9.5 14.5 7 19M8 10 3.5 8.5" /></>,
  futsal: <><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18M3.5 9h17M3.5 15h17" /></>,
  basketball: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3v18M5.6 5.6a9 9 0 0 1 0 12.8M18.4 5.6a9 9 0 0 0 0 12.8" /></>,
  volleyball: <><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0-3 8.5L12 12M12 12l7.8-4.5M12 12l-1 9M9 11.5a9 9 0 0 1-6 2.5M19.8 7.5A9 9 0 0 1 21 13" /></>,
  badminton: <><path d="M6 18 3 21M6 18a3 3 0 1 0 4.2-4.2" /><path d="m10.2 13.8 6.5-9.3 3.8 3.8-9.3 6.5" /><path d="m13.5 9 3 3M15 6.8l2.2 2.2" /></>,
}

const SPORTS = [
  { key: 'football', ready: true },
  { key: 'futsal', ready: false },
  { key: 'basketball', ready: false },
  { key: 'volleyball', ready: false },
  { key: 'badminton', ready: false },
] as const

const sportIcon = (key: string) => <svg className="hm-sport-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SPORT_ICONS[key]}</svg>

const SKILLS = ['PAC', 'SHO', 'PAS', 'DRI', 'DEF']

export default async function CompetePage() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: cookiesToSet => cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    },
  )
  const today = bangkokToday()
  const [{ data: { user } }, rankings, tournaments, stats, locale, t] = await Promise.all([
    supabase.auth.getUser(),
    getPublicRankings({ sport: ACTIVE_SPORT, season: ACTIVE_SEASON }),
    getPublicOpenTournaments(today),
    getPublicPlatformCounts(today),
    getLocale(),
    getTranslations('competePage'),
  ])

  // Open and not over yet; demo rows stand in only when there is nothing real.
  const realTournaments = ((tournaments ?? []) as Tournament[]).filter(item => (item.end_date ?? item.start_date) >= today)
  const shownTournaments: Tournament[] = realTournaments.length ? realTournaments : showDemoData ? sampleTournaments : []
  const ranks: Rank[] = (rankings?.length ? rankings : showDemoData ? samplePlayerRanks : []).slice(0, 5) as Rank[]
  const next = shownTournaments[0]
  const nextCountdown = next ? tournamentCountdown(today, next.start_date) : null
  const nextBox = next ? tournamentDayBox(locale, next.start_date) : null
  const tournamentHref = (id: string) => isSampleId(id) ? '/tournaments' : `/tournaments/${id}`
  const countdownText = !nextCountdown ? '' : nextCountdown.kind === 'days' ? t('inDays', { count: nextCountdown.count }) : t(nextCountdown.kind)
  const coverStyle = (id: string) => {
    const photo = coverDetailFor(id)
    return photo ? { backgroundImage: `url(${photo.src})` } : undefined
  }
  const footballOpen = sportOpenCount(stats)
  const moreSports = t('moreList').split('|')
  const statItems = homeStatsVisible(stats) ? [
    { icon: Trophy, label: t('statTournaments'), value: stats.tournaments },
    { icon: CalendarDays, label: t('statOpen'), value: stats.openTournaments },
    { icon: Users, label: t('statAthletes'), value: stats.athletes },
    { icon: BarChart3, label: t('statResults'), value: stats.results },
  ] : []
  const features = [
    { icon: ClipboardList, title: t('featureManage'), body: t('featureManageBody') },
    { icon: BarChart3, title: t('featureRating'), body: t('featureRatingBody') },
    { icon: IdCard, title: t('featureCard'), body: t('featureCardBody') },
    { icon: UserSearch, title: t('featureSearch'), body: t('featureSearchBody') },
  ]

  // The sample cards on the ring: one card per step. A sample athlete, never a real one;
  // skills a coach has not assessed are a dash; every card is labelled a sample.
  const card = (tier: RingCard['tier'], n: 1 | 2 | 3, rating: string, points: string, badges: string, skills: string[]): RingCard => ({
    tier, step: t(`ring.step${n}`), title: t(`ring.title${n}`), body: t(`ring.body${n}`), rating, ratingLabel: t('ring.rating'), position: 'FW',
    name: t('ring.name'), facts: [{ label: t('ring.points'), value: points }, { label: t('ring.badges'), value: badges }],
    stats: SKILLS.map((label, index) => ({ label, value: skills[index] ?? '—' })),
  })
  const ringCards = [
    card('starter', 1, '—', '0', '0', []),
    card('rated', 2, '1,024', '120', '1', []),
    card('hall', 3, '1,860', '2,450', '12', ['82', '79', '74', '80', '61']),
  ]

  return (
    <main className="hm gl gl-scene" style={BACKDROP ? { '--gl-backdrop-photo': `url(${BACKDROP.src})` } as React.CSSProperties : undefined}>
      <div className="hm-stage cp-stage" style={STADIUM ? { '--gl-stadium-photo': `url(${STADIUM.src})` } as React.CSSProperties : undefined}>
        {/* The bar sits on the dark stadium photo, as on every other glass page head. */}
        <PageHeader back={{ href: '/', label: t('back') }} />
        <span className="hm-beam" aria-hidden="true" />
        <section className="hm-hero">
          <div className="hm-hero-text">
            <h1><span className="hm-line">{t('title')}</span></h1>
            <p>{t('lead')}</p>
            <form className="hm-search hm-search-wide gl-panel" action="/tournaments" role="search">
              <Search size={18} aria-hidden="true" />
              <label className="hm-sr" htmlFor="cp-q">{t('searchLabel')}</label>
              <input id="cp-q" name="q" type="search" placeholder={t('searchPlaceholder')} maxLength={60} enterKeyHint="search" />
            </form>
            <div className="hm-ctas">
              <Link href="/tournaments" className="gl-btn gl-btn-primary hm-cta">{t('findTournaments')}<ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href="/venues" className="hm-cta-ghost">{t('venues')}</Link>
            </div>
            <Link href="/dashboard" className="hm-organizer">{t('organizer')}</Link>
            <div className="hm-sports" aria-label={t('sportsLabel')}>
              <span>{t('sports')}</span>
              {SPORTS.map(sport => sport.ready
                ? <Link key={sport.key} href="/tournaments" className="hm-sport is-on">{sportIcon(sport.key)}<span>{t(`sportNames.${sport.key}`)}</span>{footballOpen !== null && <span className="hm-sport-count gl-num">{t('openCount', { count: footballOpen })}</span>}</Link>
                : <span key={sport.key} className="hm-sport is-soon">{sportIcon(sport.key)}<span>{t(`sportNames.${sport.key}`)}</span><small className="hm-soon">{t('soon')}</small></span>)}
              <details className="hm-more">
                <summary className="hm-sport is-more"><Plus size={16} aria-hidden="true" /><span>{t('moreSports')}</span><span className="hm-more-count gl-num">{moreSports.length}</span></summary>
                <div className="hm-more-panel gl-panel">
                  <p><b>{t('moreTitle')}</b><small>{t('moreBody')}</small></p>
                  <ul>{moreSports.map(name => <li key={name}>{name}</li>)}</ul>
                </div>
              </details>
            </div>
          </div>
        </section>

        {statItems.length > 0 && <section className="hm-stats" aria-label={t('statsLabel')}>
          {statItems.map(item => <div className="hm-stat gl-panel gl-reveal" key={item.label}>
            <span className="hm-stat-icon"><item.icon size={24} aria-hidden="true" /></span>
            <div><small>{item.label}</small><b className="gl-num">{item.value.toLocaleString('en-US')}</b></div>
          </div>)}
        </section>}
      </div>

      <div className="hm-body">
        <section className="hm-next-row" aria-label={t('tournamentsLabel')}>
          {next && nextBox && <aside className="hm-next gl-panel" aria-labelledby="hm-next-name">
            <div className="hm-next-top">
              <span className="gl-status is-open">{t('next')}</span>
              {isSampleId(next.id) && <span className="gl-status is-warn">{t('sample')}</span>}
              {nextCountdown && <span className={`hm-next-count${nextCountdown.kind === 'live' ? ' is-live' : ''}`}>{countdownText}</span>}
            </div>
            <div className="hm-next-main">
              <span className="hm-next-date gl-num"><b>{nextBox.day}</b><small>{nextBox.month}</small></span>
              <div>
                <h2 id="hm-next-name">{next.name}</h2>
                {next.location && <p><MapPin size={14} aria-hidden="true" />{next.location}</p>}
              </div>
            </div>
            <dl className="hm-next-facts gl-num">
              <div><dt>{t('fee')}</dt><dd>{tournamentFee(next.fee) ?? t('free')}</dd></div>
              {Number(next.max_teams) > 0 && <div><dt>{t('teams')}</dt><dd>{Number(next.max_teams)}</dd></div>}
              <div><dt>{t('dates')}</dt><dd>{tournamentDateRange(locale, next.start_date, next.end_date)}</dd></div>
            </dl>
            <Link href={tournamentHref(next.id)} className="gl-btn gl-btn-primary hm-next-cta">{t('nextCta')}<ArrowRight size={18} aria-hidden="true" /></Link>
          </aside>}

          {/* No open tournament yet: three sample cards on a turning ring tell the three
              steps instead of an empty space (owner, 21 Oct 2026). */}
          {!next && <HomeCardRing cards={ringCards} ctaHref={user ? '/card' : '/login'} labels={{ sample: t('ring.sample'), region: t('ring.region'), previous: t('ring.previous'), next: t('ring.next'), pause: t('ring.pause'), play: t('ring.play'), cta: t('ring.cta'), slide: t('ring.slide') }} />}
        </section>

        <section className="hm-panel gl-card gl-reveal hm-tournaments" aria-labelledby="hm-open-title">
          <div className="hm-panel-head"><h2 id="hm-open-title">{t('openTitle')}</h2><Link href="/tournaments">{t('seeAll')}<ArrowRight size={16} aria-hidden="true" /></Link></div>
          {shownTournaments.length > 0 ? <div className="hm-cards">
            {shownTournaments.slice(0, 3).map(item => {
              const box = tournamentDayBox(locale, item.start_date)
              const fee = tournamentFee(item.fee)
              return <Link key={item.id} href={tournamentHref(item.id)} className="hm-card gl-card gl-reveal">
                <span className={`hm-card-cover${coverStyle(item.id) ? ' is-photo' : ''}`} aria-hidden="true">
                  {coverStyle(item.id) && <span className="gl-cover-img" style={coverStyle(item.id)} />}
                  <span className="hm-card-date gl-num"><b>{box.day}</b><small>{box.month}</small></span>
                </span>
                <span className="hm-card-body">
                  <span className="hm-card-chips"><span className="gl-status is-open">{t('open')}</span>{isSampleId(item.id) && <span className="gl-status is-warn">{t('sample')}</span>}</span>
                  <b>{item.name}</b>
                  {item.location && <span className="hm-card-meta"><MapPin size={14} aria-hidden="true" />{item.location}</span>}
                  <span className="hm-card-meta"><CalendarDays size={14} aria-hidden="true" />{tournamentDateRange(locale, item.start_date, item.end_date)}</span>
                  <span className="hm-card-foot gl-num"><span>{fee ? <>{fee}<small>{t('perTeam')}</small></> : t('free')}</span>{Number(item.max_teams) > 0 && <span><Users size={14} aria-hidden="true" />{t('maxTeams', { count: Number(item.max_teams) })}</span>}</span>
                  <span className="hm-card-more">{t('details')}<ArrowRight size={16} aria-hidden="true" /></span>
                </span>
              </Link>
            })}
          </div> : <div className="hm-empty">
            <Trophy size={36} strokeWidth={1.4} aria-hidden="true" />
            <p>{t('openEmpty')}</p>
            <Link href="/dashboard" className="gl-btn gl-btn-secondary">{t('openEmptyCta')}</Link>
          </div>}
        </section>

        <section className="hm-panel gl-card gl-reveal hm-ranks" aria-labelledby="hm-rank-title">
          <div className="hm-panel-head"><h2 id="hm-rank-title">{t('rankTitle')}</h2><Link href="/ranking">{t('seeAll')}<ArrowRight size={16} aria-hidden="true" /></Link></div>
          <p className="hm-panel-note">{t('rankNote', { season: ACTIVE_SEASON })}</p>
          {ranks.length > 0 ? <ol className="hm-rank-list">
            {ranks.map((player, index) => <li key={player.id} className={index < 3 ? `is-medal is-${index + 1}` : undefined}>
              <Link href={isSampleId(player.id) ? '/ranking' : `/players/${player.id}`}>
                <span className={`hm-rank-pos gl-num is-${index + 1}`}>{index + 1}</span>
                <span className="hm-rank-av" aria-hidden="true">{player.player_name.trim().charAt(0)}{index === 0 && <Crown className="hm-rank-crown" size={16} />}</span>
                <span className="hm-rank-name"><b>{player.player_name}{isSampleId(player.id) && <span className="gl-status is-warn hm-rank-sample">{t('sample')}</span>}</b><small>{[player.team, player.province ? provinceName(player.province, locale === 'en' ? 'en' : 'th') : null].filter(Boolean).join(' · ')}</small></span>
                <span className="hm-rank-pts gl-num">{player.pts.toLocaleString('en-US')}</span>
              </Link>
            </li>)}
          </ol> : <div className="hm-empty">
            <BarChart3 size={36} strokeWidth={1.4} aria-hidden="true" />
            <p>{t('rankEmpty')}</p>
          </div>}
        </section>

        <section className="hm-features gl-card gl-reveal" aria-label={t('featuresLabel')}>
          {features.map(feature => <div className="hm-feature" key={feature.title}>
            <span className="hm-feature-icon"><feature.icon size={24} aria-hidden="true" /></span>
            <span><b>{feature.title}</b><small>{feature.body}</small></span>
          </div>)}
          <Link href={user ? '/profile' : '/login'} className="gl-btn gl-btn-primary hm-start">{t('start')}<ArrowRight size={18} aria-hidden="true" /></Link>
        </section>

        <footer className="hm-foot">
          <Link href="/athletes">{t('athletes')}</Link>
          <span>{t('footPromise')} · <Link href="/privacy">{t('privacy')}</Link> · <Link href="/terms">{t('terms')}</Link></span>
        </footer>
      </div>
    </main>
  )
}
