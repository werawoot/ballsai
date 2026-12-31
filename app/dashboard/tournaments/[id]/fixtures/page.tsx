import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import FixtureBoard from '@/components/FixtureBoard'
import { fetchTournamentFixtures } from '@/lib/fixture-draw'
import { recordableFixtureKeys, recordResultHref } from '@/lib/fixture-record'
import FixtureDrawForm from './FixtureDrawForm'
import PenaltyWinnerButtons from './PenaltyWinnerButtons'
import PublishFixturesToggle from './PublishFixturesToggle'

// An organizer's draw for one tournament: make or remake it, and see every fixture by
// stage, group and round. Only the tournament's organizer or an admin gets here; the
// database checks the same again when a draw is saved (sql/55).
export default async function TournamentFixturesPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=/dashboard/tournaments/${params.id}/fixtures`)

  const [t, header, { data: profile }, { data: tournament }] = await Promise.all([
    getTranslations('fixtures'),
    getTranslations('header'),
    supabase.from('profiles').select('role').eq('id', user.id).single(),
    supabase.from('tournaments').select('id, name, organizer_id').eq('id', params.id).maybeSingle(),
  ])
  const isAdmin = profile?.role === 'admin'
  const allowed = tournament && (isAdmin || tournament.organizer_id === user.id)

  const page = (children: React.ReactNode) => (
    <GlassPage header={<PageHeader back={{ href: '/dashboard', label: header('back.dashboard') }} />} kicker={t('eyebrow')} title={tournament?.name ?? t('title')}>{children}</GlassPage>
  )

  if (!allowed) return page(<p role="alert" className="gp-alert">{t('notFound')}</p>)

  const [{ count: confirmedCount }, stored, publishing] = await Promise.all([
    supabase.from('teams').select('id', { count: 'exact', head: true }).eq('tournament_id', params.id).eq('status', 'confirmed'),
    fetchTournamentFixtures(supabase, params.id),
    // sql/57 adds the column; before it, publishing is simply not offered.
    supabase.from('tournaments').select('fixtures_published_at').eq('id', params.id).maybeSingle(),
  ])
  const canPublish = !publishing.error && stored.fixtures.length > 0
  const publishedAt = (publishing.data as { fixtures_published_at?: string | null } | null)?.fixtures_published_at ?? null
  const locked = stored.fixtures.some(fixture => fixture.match_result_id)
  const recordable = recordableFixtureKeys(stored.fixtures)

  return page(<>
    <div className="gp-title-row">
      <p className="gp-meta">{t('teamsReady', { count: confirmedCount ?? 0 })}</p>
      <Link className="ui-btn ui-btn-ghost ui-btn-sm" href={`/dashboard/tournaments/${params.id}/teams`}>{t('addTeams')}</Link>
    </div>
    {stored.migrationMissing
      ? <div role="status" className="gp-card gp-stack">
          <p className="gp-note">{t('migrationMissing')}</p>
          <Link className="ui-btn ui-btn-primary" href={`/dashboard/results?tournament=${encodeURIComponent(params.id)}`}>{t('recordInstead')}</Link>
        </div>
      : <FixtureDrawForm tournamentId={params.id} hasDraw={stored.fixtures.length > 0} locked={locked} />}
    {stored.failed && <p role="alert" className="gp-alert">{t('loadFailed')}</p>}
    {canPublish && <PublishFixturesToggle tournamentId={params.id} published={Boolean(publishedAt)} />}
    {!stored.migrationMissing && !stored.failed && stored.fixtures.length === 0 && <p className="gp-muted">{t('none')}</p>}
    <FixtureBoard draw={stored} renderAction={fixture => recordable.has(fixture.fixture_key) && (
      <Link className="ui-btn ui-btn-ghost ui-btn-sm" href={recordResultHref(params.id, fixture)} style={{ gridColumn: '1 / -1' }}>{t('record')}</Link>
    )} renderExtra={fixture => fixture.home_team_id && fixture.away_team_id && (
      <PenaltyWinnerButtons tournamentId={params.id} fixtureKey={fixture.fixture_key} teams={[
        { id: fixture.home_team_id, name: stored.teamNames[fixture.home_team_id] ?? '—' },
        { id: fixture.away_team_id, name: stored.teamNames[fixture.away_team_id] ?? '—' },
      ]} />
    )} />
  </>)
}
