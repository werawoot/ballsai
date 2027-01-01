import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ClipboardCheck, GitBranch, Send, Users } from 'lucide-react'
import '../../../dashboard.css'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import Pagination from '@/components/Pagination'
import { openOutside } from '@/lib/in-app-browser'
import { parsePage } from '@/lib/pagination'
import { bangkokToday } from '@/lib/public-tournaments'
import { siteUrl } from '@/lib/seo'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { lineShareUrl } from '@/lib/team-join'
import { isOpenForTeams } from '@/lib/tournament-dates'
import { fetchTournamentTeams } from '@/lib/tournament-teams'
import { AddedTeamRow, AddTeamForm } from './AddedTeams'

// The teams of one tournament, for its organizer: add a team by name (ADR-018 part 2, sql/133), or invite its
// coach on LINE, which stays the way that gives athletes their results. Only the organizer or an admin gets here;
// the database checks the same again.
export default async function TournamentTeamsPage(props: { params: Promise<{ id: string }>; searchParams?: Promise<{ page?: string }> }) {
  const { id } = await props.params
  const page = parsePage((await props.searchParams)?.page)
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=/dashboard/tournaments/${id}/teams`)

  const [t, share, header, { data: profile }, { data: tournament }] = await Promise.all([
    getTranslations('addedTeams'),
    getTranslations('organizerShare'),
    getTranslations('header'),
    supabase.from('profiles').select('role').eq('id', user.id).single(),
    supabase.from('tournaments').select('id, name, organizer_id, status, start_date, end_date, fee, max_teams').eq('id', id).maybeSingle(),
  ])
  // Their own tournament, but not an organizer (waiting, or taken back): where that is explained, as on the edit page.
  // A profile that could not be read is not an answer.
  if (profile && tournament?.organizer_id === user.id && !['organizer', 'admin'].includes(profile.role)) redirect('/organizer-request')
  const allowed = tournament && (profile?.role === 'admin' || (profile?.role === 'organizer' && tournament.organizer_id === user.id))
  const frame = (children: React.ReactNode) => (
    <GlassPage header={<PageHeader back={{ href: '/dashboard', label: header('back.dashboard') }} />} kicker={t('eyebrow')} title={tournament?.name ?? t('eyebrow')} className="od">{children}</GlassPage>
  )
  if (!allowed) return frame(<p role="alert" className="gp-alert">{t('notFound')}</p>)

  const { entered, confirmed, teams, hasNext } = await fetchTournamentTeams(supabase, id, page)
  const full = Boolean(tournament.max_teams && entered >= tournament.max_teams)

  return frame(<>
    <section className="gp-card gp-stack">
      <h2 className="gp-title">{t('addTitle')}</h2>
      {full
        ? <><p className="gp-note">{t('full', { count: tournament.max_teams })}</p><Link href={`/dashboard/tournaments/${id}/edit`} className="ui-btn ui-btn-ghost">{t('editMax')}</Link></>
        : <AddTeamForm tournamentId={id} />}
      {Number(tournament.fee) > 0 && <p className="gp-muted">{t('feeNote')}</p>}
    </section>

    {confirmed > 1 && <div className="gp-actions">
      <Link href={`/dashboard/tournaments/${id}/fixtures`} className="ui-btn ui-btn-ghost"><GitBranch size={18} aria-hidden="true" /> {t('fixtures')}</Link>
      <Link href={`/dashboard/results?tournament=${id}`} className="ui-btn ui-btn-ghost"><ClipboardCheck size={18} aria-hidden="true" /> {t('results')}</Link>
    </div>}

    <section className="gp-card">
      <h2 className="gp-title"><Users size={18} aria-hidden="true" /> {tournament.max_teams ? t('countOf', { count: entered, max: tournament.max_teams }) : t('count', { count: entered })}</h2>
      {entered === 0
        ? <p className="gp-muted">{t('empty')}</p>
        : <ul className="od-teams">{teams.map(team => team.added
          ? <AddedTeamRow key={team.id} tournamentId={id} team={team} />
          : <li key={team.id} className="od-team">
            <div className="od-top"><b>{team.name}</b><span className={`gl-status ${team.status === 'confirmed' ? 'is-open' : 'is-warn'}`}>{t(team.status === 'confirmed' ? 'coachBadge' : 'pendingBadge')}</span></div>
            {team.status === 'pending' && <Link href="/dashboard" className="ui-btn ui-btn-ghost ui-btn-sm">{t('review')}</Link>}
          </li>)}</ul>}
      <Pagination basePath={`/dashboard/tournaments/${id}/teams`} page={page} hasNext={hasNext} />
    </section>

    {isOpenForTeams(tournament, bangkokToday()) && !full && <section className="gp-card gp-stack">
      <h2 className="gp-title">{t('inviteTitle')}</h2>
      <p className="gp-muted">{t('inviteText')}</p>
      <a href={lineShareUrl(share('text', { name: tournament.name, url: openOutside(`${siteUrl()}/tournaments/${id}`) }))} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-ghost">
        <Send size={18} aria-hidden="true" /> {share('line')}
      </a>
    </section>}
  </>)
}
