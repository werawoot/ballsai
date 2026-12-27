import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import PageHeader from '@/components/PageHeader'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { bangkokToday } from '@/lib/public-tournaments'
import { getProgram, say } from '@/lib/training/content'
import { fetchMyTraining } from '@/lib/training/data'
import { programmeEnd } from '@/lib/training/programme-end'
import { canChangeDays } from '@/lib/training/schedule'
import { trainingToday } from '@/lib/training/today'
import DaysForm from './DaysForm'
import '../../training.css'
import '../../../glass.css'
import '../../training-detail-glass.css'

// Other weekdays for a programme that is running (T76, owner 27 Dec 2026): what is trained stays, and so does the week
// the athlete is in. Anyone not on it, or whose sessions are over, belongs on the programme's own page.
export default async function DaysPage(props: { params: Promise<{ programId: string }> }) {
  const { programId } = await props.params
  const program = getProgram(programId)
  if (!program) notFound()
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/training/${program.id}/days`)}`)
  const today = bangkokToday()
  const [t, locale, mine] = await Promise.all([getTranslations('training'), getLocale(), fetchMyTraining(supabase, user.id)])
  const running = trainingToday(mine, today).programs.find(item => item.program.id === program.id)
  if (!running || programmeEnd(running.progress)) redirect(`/training/${program.id}`)

  return (
    <main className="bds-page tr gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: `/training/${program.id}`, label: say(program.title, locale) }} />
      <div className="tr-wrap tr-session">
        {/* Before sql/130 there is nowhere to keep the days already planned. */}
        {!canChangeDays(running.enrollment)
          ? <p className="tr-note" role="status">{t('notReady')}</p>
          : <DaysForm band={program.band} checkins={mine.checkins[running.enrollment.id] ?? []} enrollment={running.enrollment} perWeek={program.perWeek} programId={program.id} today={today} userId={user.id} weeks={program.weeks} />}
      </div>
    </main>
  )
}
