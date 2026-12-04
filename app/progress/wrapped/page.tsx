import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { Flame, Footprints, Trophy } from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { thaiDate } from '@/lib/athlete-private'
import { fetchTrainingHistory } from '@/lib/training/progress-data'
import { fetchRunsBetween } from '@/lib/running-data'
import { dayStreak } from '@/lib/athlete-home'
import { getProgram, say } from '@/lib/training/content'
import { WRAPPED_PERIODS, parsePeriod, periodRange, wrappedSummary } from '@/lib/training/wrapped'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import '../../glass.css'
import './wrapped.css'

// /progress/wrapped (owner, 4 Dec 2026: "ทำสรุปสถิติแบบ wrapped ต่อเลยครับ"; prototype "streak"):
// this week or this month as a few huge numbers on bright glass over the pitch: minutes, the days
// trained, days in a row now, the programme trained most and the runs logged. Only the athlete's
// own records (lib/training/wrapped.ts), and the page says so.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('wrappedPage')
  return { title: t('metaTitle') }
}

export default async function WrappedPage(props: { searchParams: Promise<{ period?: string }> }) {
  const period = parsePeriod((await props.searchParams).period)
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/progress/wrapped')

  const today = thaiDate(new Date())
  const range = periodRange(period, today)
  const [t, locale, history, runs, athlete] = await Promise.all([
    getTranslations('wrappedPage'),
    getLocale(),
    fetchTrainingHistory(supabase, user.id),
    fetchRunsBetween(supabase, user.id, range.from, range.to),
    supabase.from('athlete_profiles').select('display_name').eq('user_id', user.id).maybeSingle().then(({ data }) => data as { display_name?: string | null } | null, () => null),
  ])
  const summary = wrappedSummary({ period, today, enrollments: history.enrollments, checkins: history.checkins, runs: runs ?? [] })
  // Days in a row, as /progress counts them: every programme the athlete did not stop.
  const checkinMap: Record<string, string[]> = {}
  for (const row of history.checkins) (checkinMap[row.enrollment_id] ??= []).push(row.session_date)
  const streak = dayStreak({ available: history.available, enrollments: history.enrollments.filter(item => item.status !== 'stopped'), checkins: checkinMap }, today)

  const name = athlete?.display_name?.trim().split(/\s+/)[0] || 'none'
  const tag = locale === 'th' ? 'th-TH' : 'en-GB'
  const number = new Intl.NumberFormat(tag)
  const km = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 })
  const dateFormat = (options: Intl.DateTimeFormatOptions, day: string) => new Intl.DateTimeFormat(tag, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  const periodName = t(`periods.${period}`)
  const trained = new Set(summary.trainedDays)
  // The period's days as a calendar strip, Monday first, so the filled days read as a pattern.
  const lead = (new Date(`${range.from}T00:00:00Z`).getUTCDay() + 6) % 7
  const calendar = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: range.days }, (_, index) => {
      const date = new Date(`${range.from}T00:00:00Z`)
      date.setUTCDate(date.getUTCDate() + index)
      return date.toISOString().slice(0, 10)
    }),
  ]
  const top = summary.top ? getProgram(summary.top.programId) : null
  const runTime = (seconds: number) => t('runTime', { hours: Math.floor(seconds / 3600), minutes: Math.floor((seconds % 3600) / 60) })

  return (
    <main className="wr gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: '/progress', label: t('back') }} />
      <div className="wr-shell">
        <div className="wr-head">
          <h1>{t('title')}</h1>
          <nav className="wr-periods" aria-label={t('periodLabel')}>
            {WRAPPED_PERIODS.map(item => <Link key={item} href={`/progress/wrapped?period=${item}`} aria-current={item === period ? 'page' : undefined} className={item === period ? 'is-on' : undefined}>{t(`periods.${item}`)}</Link>)}
          </nav>
          <p className="wr-range">{t('range', { from: dateFormat({ day: 'numeric', month: 'short' }, range.from), to: dateFormat({ day: 'numeric', month: 'short', year: 'numeric' }, range.to) })}</p>
        </div>

        {!history.available && <p className="wr-card wr-note" role="status">{t('notReady')}</p>}
        {history.available && !history.complete && <p className="wr-card wr-note" role="alert">{t('incomplete')}</p>}

        {history.available && summary.empty
          ? <section className="wr-card wr-empty" aria-labelledby="wr-empty">
            <h2 id="wr-empty">{t('emptyTitle', { period: periodName })}</h2>
            <p>{t('emptyBody')}</p>
            <Link href="/today" className="wr-go">{t('toToday')}</Link>
          </section>
          : history.available && <>
            <section className="wr-card wr-hero" aria-labelledby="wr-minutes">
              <p id="wr-minutes" className="wr-lead">{t('minutesLead', { period: periodName, name })}</p>
              <p className="wr-figure"><b className="wr-n wr-giant">{number.format(summary.minutes)}</b><span>{t('minutesUnit')}</span></p>
              {summary.minutes >= 60 && <p className="wr-sub">{t('hours', { hours: Math.floor(summary.minutes / 60), minutes: summary.minutes % 60 })}</p>}
              <p className="wr-sub">{t('sessionsLine', { sessions: summary.sessions, days: summary.trainedDays.length })}</p>
              {summary.unknownLength > 0 && <p className="wr-small">{t('unknownLength', { count: summary.unknownLength })}</p>}
            </section>

            <section className="wr-card wr-days" aria-labelledby="wr-days">
              <div className="wr-row"><h2 id="wr-days">{t('daysTitle')}</h2><span className="wr-pill">{t('daysLine', { trained: summary.trainedDays.length, days: range.days })}</span></div>
              <div className="wr-week" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map(day => <span key={day}>{t(`days.d${day as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)}</span>)}</div>
              <ol className="wr-cal">
                {calendar.map((day, index) => day === null
                  ? <li key={`pad-${index}`} className="is-pad" aria-hidden="true" />
                  : <li key={day} className={trained.has(day) ? 'is-on' : undefined}>
                    <span aria-hidden="true">{Number(day.slice(8))}</span>
                    <span className="sr-only">{dateFormat({ weekday: 'long', day: 'numeric', month: 'long' }, day)}: {trained.has(day) ? t('dayTrained') : t('dayNot')}</span>
                  </li>)}
              </ol>
            </section>

            <div className="wr-pair">
              <section className="wr-card wr-dark" aria-labelledby="wr-streak">
                <Flame size={22} aria-hidden="true" />
                <h2 id="wr-streak">{t('streakTitle')}</h2>
                <p className="wr-figure"><b className="wr-n wr-big">{streak}</b><span>{t('streakUnit')}</span></p>
              </section>
              {top && summary.top && <section className="wr-card" aria-labelledby="wr-top">
                <Trophy size={22} aria-hidden="true" className="wr-icon" />
                <h2 id="wr-top">{t('topTitle')}</h2>
                <p className="wr-top-name">{say(top.title, locale)}</p>
                <p className="wr-sub">{t('topLine', { count: summary.top.sessions })}</p>
              </section>}
            </div>

            {runs === null && <p className="wr-card wr-note" role="status">{t('runsFailed')}</p>}
            {summary.runs.count > 0 && <section className="wr-card" aria-labelledby="wr-run">
              <Footprints size={22} aria-hidden="true" className="wr-icon" />
              <h2 id="wr-run">{t('runTitle')}</h2>
              <p className="wr-figure"><b className="wr-n wr-big">{km.format(summary.runs.distanceM / 1000)}</b><span>{t('runUnit')}</span></p>
              <p className="wr-sub">{t('runLine', { count: summary.runs.count, time: runTime(summary.runs.durationS) })}</p>
            </section>}
          </>}

        <p className="wr-source">{t('source')}</p>
      </div>
    </main>
  )
}
