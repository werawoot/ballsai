import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import PageHeader from '@/components/PageHeader'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { mayBecomeAthlete } from '@/lib/onboarding'
import { fetchAthleteAge, fetchMyAthletePrivate } from '@/lib/athlete-private'
import { bangkokToday } from '@/lib/public-tournaments'
import { canSelfStart, getProgram, say } from '@/lib/training/content'
import { fetchMyTraining } from '@/lib/training/data'
import { startGate } from '@/lib/training/age-gate'
import GuardianWait from './GuardianWait'
import ScheduleForm from './ScheduleForm'
import '../../training.css'
import '../../../glass.css'
import '../../training-detail-glass.css'

// Choosing weekdays for a programme. A signed-in athlete, or someone with no role yet (they become one
// on confirming), only a programme they may
// start alone; the database checks the same (sql/63).
export default async function StartPage(props: { params: Promise<{ programId: string }> }) {
  const { programId } = await props.params
  const program = getProgram(programId)
  if (!program) notFound()
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/training/${program.id}/start`)}`)
  const [t, locale, age, mine, athlete, profile, birthDate, links] = await Promise.all([getTranslations('training'), getLocale(), fetchAthleteAge(supabase, user.id), fetchMyTraining(supabase, user.id),
    supabase.from('athlete_profiles').select('user_id').eq('user_id', user.id).maybeSingle(),
    supabase.from('profiles').select('onboarding_persona, role').eq('id', user.id).maybeSingle(),
    // A failed read asks again rather than letting anyone through; the database checks either way (sql/127).
    fetchMyAthletePrivate(supabase).then(mine => mine.birth_date, () => null),
    supabase.from('guardian_links').select('status').eq('athlete_id', user.id).in('status', ['accepted', 'pending'])])
  const isAthlete = Boolean(athlete.data)
  if (!isAthlete && !mayBecomeAthlete(profile)) redirect(`/training/${program.id}`)
  if (!canSelfStart(program, age)) redirect(`/training/${program.id}`)
  if (mine.enrollments.some(item => item.program_id === program.id)) redirect(`/training/${program.id}/session`)

  const linked = (status: string) => (links.data ?? []).some(link => link.status === status)
  const gate = startGate({ birthDate, guardianAccepted: linked('accepted'), today: bangkokToday() })

  return (
    <main className="bds-page tr gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: `/training/${program.id}`, label: say(program.title, locale) }} />
      <div className="tr-wrap tr-session">
        {!mine.available
          ? <p className="tr-note" role="status">{t('notReady')}</p>
          : gate === 'waitGuardian'
          ? <GuardianWait programId={program.id} email={user.email ?? ''} requested={linked('pending')} />
          : <ScheduleForm asksBirthDate={gate === 'askBirthDate'} isAthlete={isAthlete} band={program.band} minutes={program.minutes} perWeek={program.perWeek} programId={program.id} today={bangkokToday()} userId={user.id} weeks={program.weeks} />}
      </div>
    </main>
  )
}
