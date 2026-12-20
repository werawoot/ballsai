import { Pitch } from '@/app/training/Stadium'
import { timedDay } from '@/lib/training/stadium'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { Check, Flame, Play } from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { thaiDate } from '@/lib/athlete-private'
import { fetchMyTraining } from '@/lib/training/data'
import { trainingToday } from '@/lib/training/today'
import { say } from '@/lib/training/content'
import { dayStreak } from '@/lib/athlete-home'
import { bangkokHour, dayPart, todaySummary, type TodayDay } from '@/lib/training/today-page'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import '../glass.css'
import './today.css'

// /today, the training app's first screen (owner, 4 Dec 2026: "ทำหน้า 'วันนี้' ต่อเลยครับ";
// prototype "today"): a greeting, today's sessions with one tap to start, the week's dots and the
// week's minutes, in large numbers on bright glass over a real pitch photo. Every number is the
// athlete's own check-ins (SQL63) against the programmes they chose (lib/training/today-page.ts);
// nothing is measured per minute or per drill, and the page says so.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('todayPage')
  return { title: t('metaTitle') }
}

export default async function TodayPage() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/today')

  const [t, locale, training, athlete] = await Promise.all([
    getTranslations('todayPage'),
    getLocale(),
    fetchMyTraining(supabase, user.id),
    // Their own row only (RLS); the name is shown to them alone.
    supabase.from('athlete_profiles').select('display_name').eq('user_id', user.id).maybeSingle().then(({ data }) => data as { display_name?: string | null } | null, () => null),
  ])
  const today = thaiDate(new Date())
  const view = training.available ? trainingToday(training, today) : null
  const summary = todaySummary(view, view ? dayStreak(training, today) : 0)
  const greeting = t(`greeting.${dayPart(bangkokHour(new Date()))}`)
  const name = athlete?.display_name?.trim().split(/\s+/)[0] ?? ''
  const dateFormat = (options: Intl.DateTimeFormatOptions, day: string) => new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  const recorded = timedDay(training, today)
  const target = summary.sessions.reduce((sum, item) => sum + item.minutes, 0)
  const firstOpen = summary.sessions.find(item => !item.done)

  const helloLine = summary.state === 'train' ? t('minutesLeft', { count: summary.minutesLeft })
    : summary.state === 'allDone' ? t('allDone')
    : summary.state === 'rest' ? t('restBody')
    : null
  const dayText = (day: TodayDay) => day.planned === 0 ? t('dayRest')
    : day.done >= day.planned ? t('dayDone')
    : day.done > 0 ? t('dayPartial', { done: day.done, planned: day.planned })
    : t('dayPlanned')

  return (
    <main className="td gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader />
      <div className="td-shell">
        <div className="td-field">
          <Pitch pose="today" label={t('illustration')} />
          {target > 0 && recorded != null && <>
            <svg className="td-arc" viewBox="0 0 100 100" aria-hidden="true">
              <path d="M12 81 A46 46 0 0 1 88 81" pathLength="100" strokeDasharray=".2 2" stroke="white" />
              <path d="M12 81 A46 46 0 0 1 88 81" pathLength="100" strokeDasharray={Math.min(100, recorded / (60 * target) * 100) + ' 100'} stroke="#00d960" />
            </svg>
            <div className="td-meter">
              <strong>{new Intl.NumberFormat(locale, {maximumFractionDigits: 1}).format(recorded / 60)}</strong> / {target}
              <small>{t('trainedToday')}</small>
            </div>
          </>}
        </div>
        <section className="td-hello" aria-labelledby="td-hello">
          <div>
            <h1 id="td-hello">{name ? t('hello', { greeting, name }) : t('helloNoName', { greeting })}</h1>
            {helloLine && <p>{helloLine}</p>}
          </div>
          {summary.streak > 0 && <p className="td-streak">
            <Flame size={18} aria-hidden="true" /><b className="td-n" aria-hidden="true">{summary.streak}</b><small aria-hidden="true">{t('streak', { count: summary.streak })}</small>
            <span className="sr-only">{t('streakLabel', { count: summary.streak })}</span>
          </p>}
        </section>

        {summary.state === 'unavailable' && <p className="td-card td-note" role="status">{t('notReady')}</p>}

        {summary.state === 'noProgramme' && <section className="td-card td-empty" aria-labelledby="td-empty">
          <h2 id="td-empty">{t('noProgramme')}</h2>
          <p>{t('noProgrammeBody')}</p>
          <div className="td-actions">
            <Link href="/training?tab=programs" className="td-go">{t('pickProgramme')}</Link>
            <Link href="/training/try" className="td-go is-line">{t('tryFirst')}</Link>
          </div>
        </section>}

        {(summary.state === 'rest' || summary.state === 'train' || summary.state === 'allDone') && <>
          <section className="td-card td-week" aria-labelledby="td-week">
            <h2 id="td-week" className="sr-only">{t('weekTitle')}</h2>
            <p className="td-date">
              <b className="td-n" aria-hidden="true">{dateFormat({ day: '2-digit' }, today)}</b>
              <span aria-hidden="true">{dateFormat({ month: 'short' }, today)}</span>
              <span className="sr-only">{dateFormat({ weekday: 'long', day: 'numeric', month: 'long' }, today)}</span>
            </p>
            <ol className="td-days">
              {summary.days.map(day => <li key={day.date} className={`${day.planned === 0 ? '' : day.done >= day.planned ? 'is-done' : day.done > 0 ? 'is-partial' : 'is-planned'}${day.isToday ? ' is-today' : ''}`}>
                <i aria-hidden="true">{day.planned > 0 && day.done >= day.planned && <Check size={13} strokeWidth={3} />}</i>
                <small aria-hidden="true">{t(`days.d${day.weekday as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)}</small>
                <span className="sr-only">{dateFormat({ weekday: 'long' }, day.date)}: {dayText(day)}</span>
              </li>)}
            </ol>
          </section>

          <section className="td-card td-plan" aria-labelledby="td-plan">
            <div className="td-row">
              <h2 id="td-plan">{t('sessionsToday')}</h2>
              {summary.planned > 0 && <span className="td-pill">{t('sessionsOf', { done: summary.done, planned: summary.planned })}</span>}
            </div>
            {summary.state === 'rest'
              ? <div className="td-rest">
                <p className="td-big">{t('rest')}</p>
                {summary.next && <p>{t('next', { date: dateFormat({ weekday: 'short', day: 'numeric', month: 'short' }, summary.next.date), title: say(summary.next.program.title, locale) })}</p>}
              </div>
              : <>
                {summary.state === 'allDone'
                  ? <p className="td-figure"><b className="td-n td-huge">{summary.done}</b><span>{t('doneTodayUnit')}</span></p>
                  : <p className="td-figure"><b className="td-n td-huge">{summary.minutesLeft}</b><span>{t('minutesLeftUnit')}</span></p>}
                <ul className="td-sessions">
                  {summary.sessions.map(item => <li key={item.programId}>
                    <Link href={`/training/${item.programId}`} className="td-session-text">
                      <b>{say(item.program.title, locale)}</b>
                      <small>{t('minutes', { count: item.minutes })} · {t('drills', { count: item.drills })} · {t('programWeek', { week: item.week, weeks: item.weeks })}</small>
                    </Link>
                    {item.done
                      ? <span className="td-done"><Check size={16} strokeWidth={3} aria-hidden="true" />{t('done')}</span>
                      : <Link href={`/training/${item.programId}/session`} className={`td-start${item === firstOpen ? ' is-primary' : ''}`}><Play size={15} aria-hidden="true" />{t('start')}</Link>}
                  </li>)}
                </ul>
              </>}
          </section>

          {summary.week && <section className="td-card td-total" aria-labelledby="td-total">
            <div className="td-row">
              <h2 id="td-total">{t('weekTitle')}</h2>
              <span className="td-muted">{t('weekLine', { done: summary.week.done, planned: summary.week.planned })}</span>
            </div>
            <p className="td-figure"><b className="td-n td-huge">{summary.week.minutes}</b><span>{t('minuteUnit')}</span></p>
            <div className="td-meter" role="progressbar" aria-valuemin={0} aria-valuemax={summary.week.planned} aria-valuenow={summary.week.done} aria-label={t('weekTitle')}>
              <i style={{ width: `${Math.min(100, summary.week.percent)}%` }} />
            </div>
            <p className="td-credit">{t('weekCredit')}</p>
            <p className="td-credit"><Link href="/progress/wrapped?period=week">{t('recap')} →</Link></p>
          </section>}

          <p className="td-links"><Link href="/training?tab=mine">{t('allTraining')} →</Link></p>
        </>}

        <p className="td-self">{t('selfNote')}</p>
      </div>
    </main>
  )
}
