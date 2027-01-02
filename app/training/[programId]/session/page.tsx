import { trainingToday } from '@/lib/training/today'
import { todaySummary } from '@/lib/training/today-page'
import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import PageHeader from '@/components/PageHeader'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { bangkokToday } from '@/lib/public-tournaments'
import { drillImage, drillMotion, getProgram, say, sessionDrills } from '@/lib/training/content'
import { fetchMyTraining, lastEffort } from '@/lib/training/data'
import { fetchStartGate } from '@/lib/training/age-gate-data'
import { consentOf, fetchConsentForm } from '@/lib/consent'
import { programmeEnd } from '@/lib/training/programme-end'
import { planOf, trainingProgress } from '@/lib/training/schedule'
import { tournamentDateRange } from '@/lib/tournament-dates'
import SessionRunner from './SessionRunner'
import '../../training.css'
import '../../../glass.css'
import '../../training-detail-glass.css'
import '../../try/try.css'

// Today's session, guided (app/training/[programId]/session/SessionRunner.tsx): the plan, then one drill at a time. Everything the
// runner needs is worked out here, so the client only ticks and saves.
export default async function SessionPage(props: { params: Promise<{ programId: string }>; searchParams: Promise<{ short?: string }> }) {
  const [{ programId }, { short }] = await Promise.all([props.params, props.searchParams])
  const program = getProgram(programId)
  if (!program) notFound()
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/training/${program.id}/session${short === '1' ? '?short=1' : ''}`)}`)
  const [t, locale, mine, start, consents] = await Promise.all([getTranslations('training'), getLocale(), fetchMyTraining(supabase, user.id), fetchStartGate(supabase, user.id), fetchConsentForm(supabase, [user.id], 'th')])
  const enrollment = mine.enrollments.find(item => item.program_id === program.id)
  if (!enrollment) redirect(`/training/${program.id}`)
  // Under 11 with no guardian (the link was ended): said before the session, not after it (sql/127).
  if (start.gate === 'waitGuardian') redirect(`/training/${program.id}/start`)
  const today = bangkokToday()
  // Chosen on a day already trained: its first day is tomorrow (newRoundStart), and that page says so.
  if (enrollment.start_date > today) redirect(`/training/${program.id}`)
  const checkins = mine.checkins[enrollment.id] ?? []
  const progress = trainingProgress({ ...planOf(enrollment), weeks: program.weeks, checkins, today })
  // Its sessions are over: training on starts a new round. On the day of the last one its result still shows.
  if (programmeEnd(progress) && !progress.doneToday) redirect(`/training/${program.id}/start`)
  // What "Done" will show: the same numbers once today's check-in is in.
  const after = trainingProgress({ ...planOf(enrollment), weeks: program.weeks, checkins: [...checkins, today], today })

  // The week's ring as it stands once this session is saved, across every active programme (as /today).
  const saved = { ...mine, checkins: { ...mine.checkins, [enrollment.id]: [...new Set([...checkins, today])] } }
  const week = todaySummary(trainingToday(saved, today)).week

  // How hard it felt is asked from 20 (sql/144); once a version of the consents is on, with the consent (sql/138), which an adult gives themself.
  const consent = consents && consentOf(consents, user.id)

  return (
    <main className="bds-page tr gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: `/training/${program.id}`, label: say(program.title, locale) }} />
      <div className="tr-wrap tr-session">
        <SessionRunner
          askEffort={consent ? consent.health : start.adult}
          offerEffort={Boolean(consent?.adult && !consent.health)}
          startShort={short === '1'}
          week={week}
          after={{ done: after.done, total: after.total, next: after.next ? tournamentDateRange(locale, after.next) : null, end: programmeEnd(after) }}
          alreadyDone={progress.doneToday}
          drills={sessionDrills(program).map(drill => ({ id: drill.id, image: drillImage(drill.id), motion: drillMotion(drill.id), name: say(drill.name, locale), dose: say(drill.dose, locale), doseEn: drill.dose.en, how: say(drill.how, locale), seconds: drill.seconds }))}
          enrollmentId={enrollment.id}
          lastEffort={lastEffort(mine, enrollment.id, today)}
          heading={{ code: program.code, title: say(program.title, locale), week: t('session.weekOf', { week: progress.week, done: Math.min(progress.done + 1, progress.total), total: progress.total }) }}
          plannedToday={progress.today === today}
          programId={program.id}
          today={today}
          userId={user.id}
        />
      </div>
    </main>
  )
}
