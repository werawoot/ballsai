import { Pitch } from '@/app/training/Stadium'
import WeekRing from '@/app/training/WeekRing'
import { timedDay } from '@/lib/training/stadium'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { ChevronRight, Play } from 'lucide-react'
import InstallApp from '@/components/InstallApp'
import TrainingReminder from '@/components/TrainingReminder'
import PageHeader from '@/components/PageHeader'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { fetchAthleteAge, thaiDate } from '@/lib/athlete-private'
import { fetchMyTraining, lastEffort } from '@/lib/training/data'
import { fetchReminder } from '@/lib/training/reminder'
import { canChangeDays } from '@/lib/training/schedule'
import { trainingToday } from '@/lib/training/today'
import { drillImage, drillMotion, getProgram, say, sessionDrills } from '@/lib/training/content'
import { sessionPlans, stepMinutes } from '@/lib/training/guided-run'
import { restQuestion } from '@/lib/training/rest-quiz'
import { programmeAfter } from '@/lib/training/programme-end'
import { todaySummary, weekLine, type TodaySession } from '@/lib/training/today-page'
import { tryClock } from '@/lib/training/try'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { homeKind } from '@/lib/role-home'
import { fetchCoachDay, fetchGuardianDay } from '@/lib/role-today-data'
import CoachToday from './CoachToday'
import GuardianToday from './GuardianToday'
import { TodayFailed } from './RoleToday'
import RestQuiz from './RestQuiz'
import UnsavedSession from './UnsavedSession'
import '../glass.css'
import './today.css'

// /today, the training app's first screen (owner, 4 Dec 2026), made simple on 24 Dec 2026 ("ใช้งานง่าย
// อยากใช้ทุกวัน"): the week's ring, today's session and one button, on one phone screen. Days in a
// row, minutes and the calendar are on /progress. The ring counts the athlete's own check-ins
// (SQL63) and says so. Minutes are the length of the session timer the button opens, so this page
// and the session never disagree. When a programme's sessions are over it says so and offers the next one
// or another round (owner, 25 Dec 2026), instead of a rest day for ever. A guardian and a coach have a
// day of their own (owner, 1 Jan 2027; lib/role-today.ts): their child's, and their team's.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('todayPage')
  return { title: t('metaTitle') }
}

export default async function TodayPage() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/today')

  const [t, locale, training, reminder, { data: profile, error: roleError }] = await Promise.all([getTranslations('todayPage'), getLocale(), fetchMyTraining(supabase, user.id), fetchReminder(supabase, user.id), supabase.from('profiles').select('onboarding_persona, role').eq('id', user.id).maybeSingle()])
  const at = new Date(), now = at.getTime(), today = thaiDate(at)
  // What a session kept on this phone is called (UnsavedSession): the programmes being followed.
  const titles = Object.fromEntries(training.enrollments.flatMap(item => { const program = getProgram(item.program_id); return program ? [[item.id, say(program.title, locale)]] : [] }))
  const kind = homeKind({ persona: profile?.onboarding_persona, role: profile?.role })
  const own = training.enrollments.length > 0 ? { userId: user.id, today, titles } : null
  // Not knowing whose day it is, the page says so; somebody with a programme of their own still has it.
  if (roleError && !own) { console.error(JSON.stringify({ level: 'error', event: 'today_role_failed', code: roleError.code ?? null })); return <TodayFailed now={now} /> }
  if (kind === 'guardian') return <GuardianToday day={await fetchGuardianDay(supabase, user.id, now, (await getTranslations('guardianPage'))('childFallback'))} now={now} own={own} />
  if (kind === 'coach') return <CoachToday day={await fetchCoachDay(supabase, user.id, now)} now={now} own={own} />
  const summary = todaySummary(training.available ? trainingToday(training, today) : null)
  // The plan the session opens with, easier after "very hard".
  const plan = (item: TodaySession) => {
    const drills = sessionDrills(item.program).map(drill => ({ seconds: drill.seconds, doseEn: drill.dose.en }))
    const plans = sessionPlans(drills, lastEffort(training, item.enrollmentId, today))
    return { drills: drills.length, minutes: stepMinutes(plans.first), short: stepMinutes(plans.short) }
  }
  const open = summary.sessions.filter(item => !item.done)
  const [session, ...later] = open
  const length = session ? plan(session) : null
  const recorded = timedDay(training, today)
  const nextLine = summary.next && t('next', {
    date: new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${summary.next.date}T00:00:00Z`)),
    title: say(summary.next.program.title, locale),
  })
  const ended = summary.state === 'ended' ? summary.ended[0] : null
  // The next programme fits the person's age today, asked only here: every other state does without it.
  const following = ended && programmeAfter(ended.program, await fetchAthleteAge(supabase, user.id))
  const again = ended && { href: `/training/${ended.program.id}/start`, label: t('ended.again') }
  const next = following && { href: `/training/${following.id}`, label: t(ended.end === 'completed' ? 'ended.next' : 'ended.other', { title: say(following.title, locale) }) }
  // First what fits best: the next programme after a whole one, the same one again after a broken one.
  const choices = (ended?.end === 'completed' ? [next, again] : [again, next]).filter(choice => choice !== null)
  const alsoEnded = summary.state !== 'ended' ? summary.ended[0] : null
  const week = summary.week
  // The reminder, or the home screen: offered once there is something to come back for, and never beside the start button.
  const offer = summary.state !== 'train' && Object.values(training.checkins).some(days => days.length > 0)
  // A rest day has one question about the next session's drills, in the place of the picture.
  const quiz = summary.state === 'rest' && summary.next ? restQuestion(summary.next.program, today) : null
  // Other training days (decision 22): of the one programme that runs, or the list to pick from.
  const running = training.enrollments.filter(item => canChangeDays(item) && !summary.ended.some(over => over.enrollmentId === item.id))
  const daysHref = running.length === 1 ? `/training/${running[0].program_id}/days` : running.length > 1 ? '/training?tab=mine' : null
  const line = week && weekLine(week, summary.state === 'rest')
  const sessions = week && t('ringTitle', { done: week.done, planned: week.planned })

  return (
    <main className="td gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader />
      <div className="td-shell">
        {!quiz && <div className="td-hero"><Pitch pose={summary.state === 'allDone' || ended?.end === 'completed' ? 'win' : 'today'} label={t('illustration')} /></div>}
        <section className={quiz ? 'td-card is-quiz' : 'td-card'} aria-labelledby="td-title">
          <UnsavedSession userId={user.id} today={today} titles={titles} />
          {week && line && sessions && <div className="td-week">
            <WeekRing done={week.done} planned={week.planned} title={line.left <= 0 ? t('ringFull') : sessions} note={`${line.left <= 0 ? sessions : t(line.key, { left: line.left })} · ${t('ringNote')}`} />
          </div>}

          {summary.state === 'unavailable' && <h1 id="td-title" className="td-note" role="status">{t('notReady')}</h1>}

          {summary.state === 'noProgramme' && <>
            <h1 id="td-title">{t('noProgramme')}</h1>
            <p>{t('noProgrammeBody')}</p>
            <Link href="/training?tab=programs" className="td-go">{t('pickProgramme')}</Link>
            <Link href="/training/try" className="td-go is-line">{t('tryFirst')}</Link>
          </>}

          {summary.state === 'train' && session && length && <>
            <h1 id="td-title">{say(session.program.title, locale)}</h1>
            <p>{t('planLine', { count: length.drills, minutes: length.minutes })}</p>
            <Link href={`/training/${session.programId}/session`} className="td-go"><Play size={18} aria-hidden="true" />{t('start')}</Link>
            {length.short < length.minutes && <Link href={`/training/${session.programId}/session?short=1`} className="td-go is-line">{t('shortCta', { minutes: length.short })}</Link>}
            {later.length > 0 && <div className="td-later">
              <h2>{t('more')}</h2>
              {later.map(item => <Link href={`/training/${item.programId}/session`} key={item.programId}>
                <span><b>{say(item.program.title, locale)}</b><small>{t('moreLine', { minutes: plan(item).minutes })}</small></span><ChevronRight size={18} aria-hidden="true" />
              </Link>)}
            </div>}
          </>}

          {summary.state === 'allDone' && <>
            <h1 id="td-title">{recorded ? t('trained', { time: tryClock(recorded) }) : t('allDone')}</h1>
            <p>{nextLine ?? t('restBody')}</p>
            <Link href="/progress" className="td-go">{t('toProgress')}</Link>
          </>}

          {ended && <>
            <h1 id="td-title">{t(`ended.${ended.end}Title`)}</h1>
            {/* The week's ring says where the count comes from; without a ring, this line does. */}
            <p>{t(`ended.${ended.end}Text`, { title: say(ended.program.title, locale), done: ended.done, total: ended.total })}{!week && <small>{t('ringNote')}</small>}</p>
            {choices.map((choice, index) => <Link href={choice.href} className={index === 0 ? 'td-go' : 'td-go is-line'} key={choice.href}>{choice.label}</Link>)}
          </>}

          {summary.state === 'rest' && <>
            <h1 id="td-title">{t('rest')}</h1>
            <p>{!quiz && t('restBody')}{nextLine && <>{!quiz && <br />}{nextLine}</>}</p>
            {quiz && <RestQuiz key={today + quiz.drill.id} streakSafe={!summary.makeUp} userId={user.id} day={today} asks={quiz.asks} choices={quiz.choices.map(drill => ({ id: drill.id, name: say(drill.name, locale), image: drillImage(drill.id) }))}
              drill={{ id: quiz.drill.id, name: say(quiz.drill.name, locale), how: say(quiz.drill.how, locale), image: drillImage(quiz.drill.id), motion: drillMotion(quiz.drill.id) }} />}
            {summary.makeUp && <Link href={`/training/${summary.makeUp.programId}/session`} className="td-go is-line">{t('makeUp')}</Link>}
            {summary.next && <Link href={`/training/${summary.next.programId}`} className={quiz ? 'td-all' : 'td-go is-line'}>{t('preview')}</Link>}
          </>}

          {alsoEnded && <div className="td-later">
            <Link href={`/training/${alsoEnded.program.id}`}>
              <span><b>{say(alsoEnded.program.title, locale)}</b><small>{t(`ended.${alsoEnded.end}Title`)} · {t('ended.rowHint')}</small></span><ChevronRight size={18} aria-hidden="true" />
            </Link>
          </div>}

          {summary.state !== 'noProgramme' && summary.state !== 'unavailable' && <div className="td-links">
            {daysHref && <Link href={daysHref} className="td-all">{t('changeDays')}</Link>}
            <Link href="/training?tab=programs" className="td-all">{t('allTraining')}</Link>
          </div>}
        </section>
        <TrainingReminder athleteId={user.id} offer={offer && summary.state !== 'ended'} reminder={reminder} userId={user.id}>{offer && <InstallApp />}</TrainingReminder>
      </div>
    </main>
  )
}
