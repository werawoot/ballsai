import Link from 'next/link'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { ChevronRight, Lock, ShieldCheck, Users } from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import { glassSceneStyle, PAGE_PHOTOS, PROGRAM_PHOTOS } from '@/lib/stock-photos'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { mayBecomeAthlete } from '@/lib/onboarding'
import { fetchAthleteAge } from '@/lib/athlete-private'
import { CONTENT_REVIEW, TRAINING_SOURCES, canSelfStart, coachDrills, drillImage, getProgram, namedLicence, partnerDrills, say, sessionDrills } from '@/lib/training/content'
import { bangkokToday } from '@/lib/public-tournaments'
import { fetchMyTraining } from '@/lib/training/data'
import { endedProgrammes } from '@/lib/training/programme-end'
import { canChangeDays } from '@/lib/training/schedule'
import { trainingToday } from '@/lib/training/today'
import { tournamentDateRange } from '@/lib/tournament-dates'
import StopProgramme from './StopProgramme'
import '../training.css'
import '../../glass.css'
import '../training-detail-glass.css'

// One programme: what it is, every exercise with our own picture, and where it comes
// from. One primary action at the thumb: start, go to today's session, or sign in. Someone on it also sees
// where they stand, and can stop it (StopProgramme).

export default async function ProgramPage(props: { params: Promise<{ programId: string }> }) {
  const { programId } = await props.params
  const program = getProgram(programId)
  if (!program) notFound()
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  const [t, locale, athlete, profile, age, mine] = await Promise.all([
    getTranslations('training'),
    getLocale(),
    user ? supabase.from('athlete_profiles').select('user_id').eq('user_id', user.id).maybeSingle() : null,
    user ? supabase.from('profiles').select('onboarding_persona, role').eq('id', user.id).maybeSingle() : null,
    user ? fetchAthleteAge(supabase, user.id) : null,
    user ? fetchMyTraining(supabase, user.id) : null,
  ])
  // No athlete profile yet: confirming the schedule makes one, unless the account has another role.
  const isAthlete = Boolean(athlete?.data) || (profile !== null && mayBecomeAthlete(profile))
  const today = bangkokToday()
  const view = mine && trainingToday(mine, today)
  const ended = view ? endedProgrammes(view).find(item => item.program.id === program.id) : undefined
  const running = ended ? undefined : view?.programs.find(item => item.program.id === program.id)
  const solo = sessionDrills(program), partner = partnerDrills(program), coach = coachDrills(program)
  const locked = !canSelfStart(program, age)
  const drillRow = (id: string, name: string, dose: string, isLocked = false) => <li key={id}>
    <Link className={`tr-drill${isLocked ? ' is-locked' : ''}`} href={`/training/drills/${id}`}>
      <Image alt="" height={62} src={drillImage(id)} unoptimized width={82} />
      <div><b>{name}</b><small>{dose}</small></div>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  </li>

  return (
    <main className="bds-page tr gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: `/training?band=${program.band}`, label: t('back') }} />
      <div className="tr-hero ui-dark">
        <span className="tr-hero-img"><Image alt="" fill priority sizes="100vw" src={PROGRAM_PHOTOS[program.id]?.src ?? drillImage(program.cover)} unoptimized /></span>
        <div className="tr-hero-inner">
          <div className="tr-chips">
            {CONTENT_REVIEW === 'draft' && <span className="ui-chip is-warn">{t('draft')}</span>}
            <span className="ui-chip is-self">{t(`bands.${program.band}`)}</span>
            <span className="ui-chip is-self">{t(`access.${program.access}`)}</span>
          </div>
          <small className="tr-code">{program.code.toUpperCase()}</small>
          <h1>{say(program.title, locale)}</h1>
          <p>{say(program.goal, locale)}</p>
        </div>
      </div>

      <div className="tr-wrap">
        <div className="tr-facts">
          <div className="tr-fact"><b>{program.weeks}</b><small>{t('weeksLabel')}</small></div>
          <div className="tr-fact"><b>{program.perWeek}</b><small>{t('perWeekLabel')}</small></div>
          <div className="tr-fact"><b>{program.minutes}</b><small>{t('minutesLabel')}</small></div>
        </div>

        {user && <StopProgramme enrollmentId={running?.enrollment.id ?? null} today={today} userId={user.id}>
          {running && <>
            <h2 id="tr-mine">{t('enrolled')}</h2>
            <p>{t('my.programLine', { done: running.progress.done, total: running.progress.total, week: running.progress.week, weeks: program.weeks })} · {t('selfCount')}</p>
            <p>{t('stop.days', { days: [...running.enrollment.weekdays].sort().map(day => t(`schedule.daysLong.d${day as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)).join(' · ') })}</p>
            {/* sql/130 keeps what was planned before; until it is applied there is nothing to press. */}
            {canChangeDays(running.enrollment) && <Link className="tr-quiet" href={`/training/${program.id}/days`}>{t('days.open')}</Link>}
          </>}
        </StopProgramme>}

        {locked
          ? <section className="tr-section"><div className="tr-locked"><Lock size={18} aria-hidden="true" /><span><b>{t('coachOnly')}</b>{t('coachOnlyText')}</span></div></section>
          : <>
              <section className="tr-section">
                <h2>{t('drillsTitle', { count: solo.length })}</h2>
                <ol className="tr-drills">{solo.map(drill => drillRow(drill.id, say(drill.name, locale), say(drill.dose, locale)))}</ol>
              </section>
              {partner.length > 0 && <section className="tr-section">
                <h2><Users size={16} aria-hidden="true" /> {t('partnerTitle')}</h2>
                <ul className="tr-drills">{partner.map(drill => drillRow(drill.id, say(drill.name, locale), say(drill.dose, locale)))}</ul>
              </section>}
              {coach.length > 0 && <section className="tr-section">
                <h2><Lock size={16} aria-hidden="true" /> {t('coachTitle')}</h2>
                <ul className="tr-drills">{coach.map(drill => drillRow(drill.id, say(drill.name, locale), t('access.coach_guided'), true))}</ul>
              </section>}
            </>}

        <section className="tr-section">
          <h2><ShieldCheck size={16} aria-hidden="true" /> {t('sourcesTitle')}</h2>
          <p className="tr-goal">{say(program.claim, locale)}</p>
          <div className="tr-sources" style={{ marginTop: 10 }}>
            {program.sources.map(key => TRAINING_SOURCES[key]).filter(Boolean).map(source => <div className="tr-source" key={source.url}>
              <b>{source.title}</b>
              <small>{source.author} · {namedLicence(source) ?? t('drill.ideaOnly')}</small>
              <a className="tap-44" href={source.url} rel="noreferrer" target="_blank">{t('drill.open')} ↗</a>
            </div>)}
          </div>
          <p className="tr-official">{t('notOfficial')}</p>
          <Link className="tr-quiet" href="/about">{t('whereFrom')}</Link>
        </section>
      </div>

      {!locked && <div className="tr-dock"><div className="tr-dock-inner">
        {!user
          ? <Link className="ui-btn ui-btn-primary" href={`/login?next=${encodeURIComponent(`/training/${program.id}/start`)}`}>{t('signInToStart')}</Link>
          : !isAthlete
            ? <><p className="tr-dock-hint">{t('needAthlete')}</p><Link className="ui-btn ui-btn-ghost" href="/profile">{t('needAthleteCta')}</Link></>
            : ended
              ? <><p className="tr-dock-hint">{t(`my.endedLine.${ended.end}`, { done: ended.done, total: ended.total })} · {t('selfCount')}</p><Link className="ui-btn ui-btn-primary" href={`/training/${program.id}/start`}>{t('startAgain')}</Link></>
            : running
              // Chosen on a day already trained: its first day is still to come (newRoundStart).
              ? running.enrollment.start_date > today
                ? <><p className="tr-dock-hint">{t('firstSession', { date: tournamentDateRange(locale, running.progress.next ?? running.enrollment.start_date) })}</p><Link className="ui-btn ui-btn-ghost" href="/today">{t('done.backToToday')}</Link></>
                : <Link className="ui-btn ui-btn-primary" href={`/training/${program.id}/session`}>{t('goToday')}</Link>
              : mine && !mine.available
                ? <p className="tr-dock-hint" role="status">{t('notReady')}</p>
                : <Link className="ui-btn ui-btn-primary" href={`/training/${program.id}/start`}>{t('start')}</Link>}
        <p className="tr-dock-hint">{t('painStop')}</p>
      </div></div>}
    </main>
  )
}
