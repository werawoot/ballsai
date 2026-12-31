import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import MatchResultForm from './MatchResultForm'
import { pickInitialTeams } from '@/lib/fixture-record'
import NotOrganizer from '@/components/NotOrganizer'
import MatchResultHistory from './MatchResultHistory'
import TournamentPicker from './TournamentPicker'
import { ACTIVE_SEASON, ACTIVE_SPORT } from '@/lib/season'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { parsePage } from '@/lib/pagination'
import { RESULT_HISTORY_LIMIT, fetchResultTournamentData, fetchResultTournamentsPage } from '@/lib/match-results-dashboard'

export default async function MatchResultsPage(
  props: { searchParams?: Promise<{ tournament?: string; page?: string; q?: string; teamA?: string; teamB?: string }> }
) {
  const searchParams = (await props.searchParams) ?? {}
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'organizer' && profile?.role !== 'admin') return <NotOrganizer />

  // One tournament at a time: the picker pages (and searches) the tournaments this user
  // may record for, and only the chosen one's teams, rosters and history are loaded. An
  // admin chooses from every tournament in the country.
  const isAdmin = profile?.role === 'admin'
  const page = parsePage(searchParams.page)
  const search = (searchParams.q ?? '').trim().slice(0, 80)
  const t = await getTranslations('matchResults')
  const tl = await getTranslations('labels')
  const picker = await fetchResultTournamentsPage(supabase, { userId: user.id, isAdmin, page, search })
  // Without a choice, the newest tournament is selected, as the form always did.
  const selectedId = searchParams.tournament || picker.tournaments[0]?.id || ''
  const data = selectedId
    ? await fetchResultTournamentData(supabase, { tournamentId: selectedId, userId: user.id, isAdmin, sport: ACTIVE_SPORT, season: ACTIVE_SEASON })
    : null
  const teamNames = Object.fromEntries((data?.teams ?? []).map(team => [team.id, team.name]))
  const tournamentNames = data ? { [data.tournament.id]: data.tournament.name } : {}

  return (
    <GlassPage header={<PageHeader back={{ href: '/dashboard', label: tl('dashboardLabels.back') }} />} kicker={t('eyebrow')} title={t('title')} className="mr-page">
      {/* Once a tournament is chosen the picker folds into one line, so the first screen is the match itself. */}
      <details className="mr-pick" open={!data}>
        <summary>
          {data ? <span className="mr-pick-line">{t('selected')} <b>{data.tournament.name}</b></span> : <span>{t('pickerTitle')}</span>}
          <span className="mr-pick-change">{t('change')}</span>
        </summary>
        <TournamentPicker tournaments={picker.tournaments} selectedId={selectedId} page={page} hasNext={picker.hasNext} search={search} />
      </details>

      {selectedId && !data && <p role="alert" className="gp-alert">{t('notFound')}</p>}

      {data && <>
        {data.unrecordableCount > 0 && <p role="note" className="gp-note">{t('unrecordable', { count: data.unrecordableCount })}</p>}
        {/* Keyed by tournament, so choosing another one starts the form afresh. */}
        <MatchResultForm
          key={data.tournament.id}
          tournaments={[data.tournament]}
          teams={data.confirmedTeams}
          players={data.rosterPlayers}
          initialTeams={pickInitialTeams(searchParams.teamA, searchParams.teamB, data.confirmedTeams.map(team => team.id))}
        />
        <MatchResultHistory matchResults={data.matchResults} teamNames={teamNames} tournamentNames={tournamentNames} />
        {data.matchResults.length >= RESULT_HISTORY_LIMIT && <p className="gp-muted">{t('history', { count: RESULT_HISTORY_LIMIT })}</p>}
      </>}
    </GlassPage>
  )
}
