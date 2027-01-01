import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { createServerClient } from '@supabase/ssr'
import GuardianLinksClient, { type GuardianLink } from './GuardianLinksClient'
import MyEventsPanel from '../team-members/MyEventsPanel'
import MyNewsPanel from '../team-members/MyNewsPanel'
import MyTrainingPanel from '../team-members/MyTrainingPanel'
import MyCoachNotesPanel from '../team-members/MyCoachNotesPanel'
import MyMinutesPanel from '../team-members/MyMinutesPanel'
import MyTeamStaffPanel from '../team-members/MyTeamStaffPanel'
import { fetchMyTeamHub } from '@/lib/my-team-hub'
import { addDays, planToday } from '@/lib/team-training'
import { thaiDate } from '@/lib/athlete-private'
import { needsGuardianSteps } from '@/lib/guardian-steps'
import { fetchConsentForm } from '@/lib/consent'
import { countCheckinsSince } from '@/lib/training/progress-data'
import Link from 'next/link'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { CHANGE_ROLE_PATH } from '@/lib/onboarding'
import { safeNextPath } from '@/lib/safe-next'

type Profile = { onboarding_persona: string | null }
type Progress = { xp_total: number; current_level: number }
type LinkRow = {
  id: string
  athlete_id?: string | null
  status: GuardianLink['status']
  requested_at: string
  athlete_profiles: {
    display_name: string
    is_public: boolean
    /** One object from PostgREST, since the key is the athlete; a list is read too. */
    athlete_progress: Progress | Progress[] | null
    athlete_badges: { badge_key: string }[] | null
  } | null
}

function mapLink(row: LinkRow, fallbackName: string): GuardianLink {
  const athlete = row.athlete_profiles
  return {
    id: row.id,
    athleteId: row.athlete_id ?? null,
    status: row.status,
    requested_at: row.requested_at,
    athlete: athlete ? {
      display_name: athlete.display_name || fallbackName,
      is_public: athlete.is_public,
      progress: [athlete.athlete_progress].flat()[0] ?? null,
      badge_count: athlete.athlete_badges?.length ?? 0,
    } : null,
  }
}

// ?next: a child who came from joining a team goes back to it after accepting their guardian (TeamGate.tsx).
export default async function GuardianPage(props: { searchParams?: Promise<{ next?: string | string[] }> } = {}) {
  const from = (await props.searchParams)?.next
  const next = safeNextPath(typeof from === 'string' ? from : null)
  const joining = next === '/team-members' || next.startsWith('/join/') ? next : null
  const cookieStore = await cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => cookieStore.getAll(), setAll: values => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/guardian')
  const t = await getTranslations('header')
  const tp = await getTranslations('guardianPage')

  // One wave (T59): the profile, both sides of the guardian links, and the children's team
  // data from my_team_hub (sql/92): events, news, plans, coach notes, minutes and staff.
  const [{ data: profile }, { data: guardianRows }, { data: incomingRows }, mine] = await Promise.all([
    supabase.from('profiles').select('onboarding_persona').eq('id', user.id).maybeSingle(),
    supabase.from('guardian_links').select('id, athlete_id, status, requested_at, athlete_profiles!guardian_links_athlete_id_fkey(display_name, is_public, athlete_progress(xp_total, current_level), athlete_badges(badge_key))').eq('guardian_id', user.id).order('requested_at', { ascending: false }),
    supabase.from('guardian_links').select('id, status, requested_at').eq('athlete_id', user.id).eq('status', 'pending').order('requested_at', { ascending: false }),
    fetchMyTeamHub(supabase),
  ])
  const { events, news, plans, notes: coachNotes, minutes: myMinutes, teamStaff } = mine
  // my_team_hub failed: the children's team sections below are empty for that reason, not
  // because there is nothing, so the page says so (the same message as /team-members).
  const teamLoadFailed = mine.failed
  const tr = teamLoadFailed ? await getTranslations('teamRoster') : null
  const planDay = planToday()
  const isGuardian = (profile as Profile | null)?.onboarding_persona === 'guardian'
  const incoming = ((incomingRows ?? []) as unknown as LinkRow[]).map(row => mapLink(row, tp('childFallback')))
  // Nothing waits for an answer here any more: the page they came from says what is next.
  if (joining && !isGuardian && incoming.length === 0) redirect(joining)

  const rows = (guardianRows ?? []) as unknown as LinkRow[]
  // The children's own record of the last seven days, one read for all of them; RLS answers for an accepted child only (sql/63).
  const children = isGuardian ? rows.flatMap(row => row.status === 'accepted' && row.athlete_id ? [row.athlete_id] : []) : []
  const [week, consents] = await Promise.all([
    countCheckinsSince(supabase, children, addDays(thaiDate(new Date()), -6)),
    isGuardian ? fetchConsentForm(supabase, children, await getLocale()) : null,
  ])
  const links = rows.map(row => ({ ...mapLink(row, tp('childFallback')), week: week?.get(row.athlete_id ?? '') ?? null }))
  const following = isGuardian && !needsGuardianSteps(links)
  const linked = links.some(link => link.status === 'accepted')
  const asked = !isGuardian && incoming.length > 0

  return <GlassPage header={<PageHeader back={{ href: '/profile', label: t('back.profile') }} />} title={tp(asked ? 'titleAsked' : following ? 'titleLinked' : 'title')} lead={tp(asked ? 'subAsked' : following && linked ? 'subLinked' : 'sub')}>
    {!isGuardian && incoming.length === 0 && <section className="gp-card gp-stack">
      <p className="gp-muted">{tp('notGuardian.body')}</p>
      <Link href={CHANGE_ROLE_PATH} className="ui-btn ui-btn-primary">{tp('notGuardian.changeRole')}</Link>
    </section>}
    {tr && <p role="alert" className="gp-alert">{tr('loadFailed')}</p>}
    <GuardianLinksClient isGuardian={isGuardian} links={links} incoming={incoming} joining={joining} consents={consents}>
      <MyNewsPanel rows={news} />
      <MyCoachNotesPanel rows={coachNotes} viewerId={user.id} />
      <MyMinutesPanel rows={myMinutes} viewerId={user.id} />
      <MyTrainingPanel rows={plans} thisWeek={planDay.thisWeek} today={planDay.today} />
      <MyEventsPanel rows={events} viewerId={user.id} />
      <MyTeamStaffPanel rows={teamStaff} />
    </GuardianLinksClient>
  </GlassPage>
}
