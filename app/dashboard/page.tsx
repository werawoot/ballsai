import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { Trophy, Users, CheckCircle, Clock, Plus, MapPin, Calendar, Image as ImageIcon, ClipboardCheck, ClipboardPenLine, Pencil, GitBranch, Send } from 'lucide-react'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import Image from 'next/image'
import './dashboard.css'
import ConfirmTeamButton from './ConfirmTeamButton'
import ConfirmPaymentButton from './ConfirmPaymentButton'
import RejectPaymentButton from './RejectPaymentButton'
import { approvalAction } from '@/lib/team-approval'
import NotOrganizer from '@/components/NotOrganizer'
import ToggleTournamentStatusButton from './ToggleTournamentStatusButton'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import Pagination from '@/components/Pagination'
import { parsePage } from '@/lib/pagination'
import { fetchOrganizerDashboard, tournamentStep } from '@/lib/organizer-dashboard'
import { openOutside } from '@/lib/in-app-browser'
import { bangkokToday } from '@/lib/public-tournaments'
import { siteUrl } from '@/lib/seo'
import { lineShareUrl } from '@/lib/team-join'
import { isOpenForTeams, tournamentDateRange, tournamentFee } from '@/lib/tournament-dates'

// The payment's state on the queue card (sql/105 added rejected): a word and a colour.
type SlipState = 'confirmed' | 'rejected' | 'waiting'
const slipState = (status: string): SlipState => status === 'confirmed' || status === 'rejected' ? status : 'waiting'
const SLIP_CHIP: Record<SlipState, { label: 'slipConfirmed' | 'slipRejected' | 'slipWaiting'; tone: string }> = {
  confirmed: { label: 'slipConfirmed', tone: 'is-open' },
  rejected: { label: 'slipRejected', tone: 'is-live' },
  waiting: { label: 'slipWaiting', tone: 'is-warn' },
}

export default async function DashboardPage(props: { searchParams?: Promise<{ page?: string; pending?: string }> }) {
  const tl = await getTranslations('labels')
  const ta = await getTranslations('approval')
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
    .select('*')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'organizer' && profile?.role !== 'admin') return <NotOrganizer />

  // Tournaments and the approval queue are paged separately (?page= and ?pending=), so the
  // page stays the same size however many tournaments an organizer runs over the years.
  const tournamentsPage = parsePage(searchParams.page)
  const pendingPage = parsePage(searchParams.pending)
  const { stats, tournaments: myTournaments, tournamentsHasNext, teamCounts, pendingTeams, pendingHasNext, paymentsByTeam } =
    await fetchOrganizerDashboard(supabase, { organizerId: user.id, tournamentsPage, pendingPage })
  const fixturesText = await getTranslations('fixtures')
  const teamsText = await getTranslations('addedTeams')
  const draftText = await getTranslations('tournamentDraft')
  const shareText = await getTranslations('organizerShare')
  const freeText = (await getTranslations('tournament'))('free')
  const locale = await getLocale()
  const today = bangkokToday()

  return (
    <GlassPage header={<PageHeader />} title={tl('dashboardLabels.eyebrow')} lead="จัดการรายการแข่งขันของคุณ" className="od">

      {stats.tournaments > 0 && <div className="gp-figures">
        {[
          { icon: <Trophy size={20} aria-hidden="true" />, label: 'รายการ', value: stats.tournaments },
          { icon: <Clock size={20} aria-hidden="true" />, label: 'รอยืนยัน', value: stats.pending },
          { icon: <CheckCircle size={20} aria-hidden="true" />, label: 'ยืนยันแล้ว', value: stats.confirmed },
        ].map(figure => <div key={figure.label} className="gp-card gp-figure">{figure.icon}<b>{figure.value}</b><span>{figure.label}</span></div>)}
      </div>}

      {/* What waits for the organizer comes before what is theirs to look at (owner, 1 Jan 2027). */}
      {/* Shown by the total, not this page's rows: a page emptied by approvals keeps its way back. */}
      {(stats.pending > 0 || pendingPage > 1) && (
        <section className="gp-stack">
          <h2 className="gp-title"><Clock size={18} aria-hidden="true" /> รอการยืนยัน ({stats.pending})</h2>
          {pendingTeams.map(team => {
            const payment = paymentsByTeam[team.id]
            const action = approvalAction(team.tournaments?.fee, payment ?? null)
            return (
              <article key={team.id} className="gp-card gp-stack">
                <div>
                  <div className="od-top"><h3>{team.name}</h3><span className="gl-status is-warn">รอยืนยัน</span></div>
                  <p className="gp-muted">{team.tournaments?.name}</p>
                </div>

                {/* PAYMENT SLIP */}
                {payment ? <>
                  <p className="gp-meta"><ImageIcon size={15} aria-hidden="true" /> หลักฐานการชำระเงิน</p>
                  <div className="gp-inset gp-stack">
                    <div className="od-line"><span className="gp-meta">ยอดชำระ</span><b className="od-fee">฿{payment.amount?.toLocaleString()}</b></div>
                    <div className="od-line"><span className="gp-meta">สถานะ</span><span className={`gl-status ${SLIP_CHIP[slipState(payment.status)].tone}`}>{ta(SLIP_CHIP[slipState(payment.status)].label)}</span></div>
                    {payment.status === 'rejected' && (
                      <p className="gp-muted">
                        {typeof payment.rejection_reason === 'string' && payment.rejection_reason ? ta('slipRejectedReason', { reason: payment.rejection_reason }) : null}
                        <b className="od-wait">{ta('waitingNewSlip')}</b>
                      </p>
                    )}
                  </div>
                  {payment.slip_url && (
                    <a href={`/api/payments/${payment.id}/slip`} target="_blank" rel="noopener noreferrer" className="od-slip">
                      <Image src={`/api/payments/${payment.id}/slip`} alt="slip" width={640} height={900} unoptimized />
                      <span>แตะเพื่อดูรูปขนาดเต็ม</span>
                    </a>
                  )}
                </> : (
                  <p className="gp-inset gp-muted">{action === 'confirmTeam' ? tl('dashboardLabels.freeNoSlip') : '⏳ ยังไม่ได้อัปโหลดสลิป'}</p>
                )}

                <div className="gp-stack">
                  {action === 'confirmPayment' && payment && <ConfirmPaymentButton paymentId={payment.id} />}
                  {action === 'confirmPayment' && payment && <RejectPaymentButton paymentId={payment.id} />}
                  {action === 'confirmTeam' && <ConfirmTeamButton teamId={team.id} action="confirmed" />}
                  <ConfirmTeamButton teamId={team.id} action="rejected" />
                </div>
              </article>
            )
          })}
          <Pagination basePath="/dashboard" page={pendingPage} hasNext={pendingHasNext} pageParam="pending" params={{ page: tournamentsPage > 1 ? String(tournamentsPage) : '' }} />
        </section>
      )}

      <section id="my-tournaments" className="gp-stack">
        <div className="gp-title-row">
          <h2 className="gp-title"><Trophy size={18} aria-hidden="true" /> รายการของฉัน</h2>
          <Link href="/dashboard/create" className="ui-btn ui-btn-ghost ui-btn-sm"><Plus size={16} aria-hidden="true" /> สร้างรายการ</Link>
        </div>

        {stats.tournaments > 0 || tournamentsPage > 1 ? <>
          {myTournaments.map(t => {
            const counts = teamCounts[t.id] ?? { total: 0, pending: 0, entered: 0 }
            const step = tournamentStep(t, counts, today)
            const playable = counts.entered - counts.pending > 1
            const places = {
              teams: { href: `/dashboard/tournaments/${t.id}/teams`, icon: <Users size={16} aria-hidden="true" />, text: step === 'teams' ? teamsText('addTitle') : teamsText('open') },
              fixtures: { href: `/dashboard/tournaments/${t.id}/fixtures`, icon: <GitBranch size={16} aria-hidden="true" />, text: step === 'fixtures' ? fixturesText('title') : fixturesText('open') },
              results: { href: `/dashboard/results?tournament=${t.id}`, icon: <ClipboardCheck size={16} aria-hidden="true" />, text: teamsText('results') },
            }
            const inviting = isOpenForTeams(t, today) && !(t.max_teams && counts.entered >= t.max_teams)
            // Nothing to draw or record before two teams are confirmed.
            const others = (playable ? ['teams', 'fixtures', 'results'] as const : ['teams'] as const).filter(key => key !== step)
            return (
              <article key={t.id} className="gp-card gp-stack">
                <div className="od-top">
                  <h3>{t.name}</h3>
                  <span className={`gl-status ${t.status === 'open' ? 'is-open' : t.status === 'draft' ? 'is-warn' : 'is-muted'}`}>
                    {t.status === 'open' ? 'เปิดรับสมัคร' : t.status === 'draft' ? draftText('badge') : 'ปิดรับสมัคร'}
                  </span>
                </div>
                <div>
                  <p className="gp-meta"><MapPin size={15} aria-hidden="true" /> {t.location}</p>
                  <p className="gp-meta"><Calendar size={15} aria-hidden="true" /> {tournamentDateRange(locale, t.start_date, t.end_date)}</p>
                </div>
                <div className="gp-inset od-line">
                  <span className="gp-meta"><Users size={15} aria-hidden="true" /> {counts.total} ทีม</span>
                  {counts.pending > 0 && <span className="gl-status is-warn">{counts.pending} รอยืนยัน</span>}
                  <b className="od-fee">{tournamentFee(t.fee) ?? freeText}</b>
                </div>
                {step === 'open' ? <ToggleTournamentStatusButton tournamentId={t.id} status={t.status} main />
                  : step && <Link href={places[step].href} className="ui-btn ui-btn-primary">{places[step].icon} {places[step].text}</Link>}
                {/* Inviting teams is what an open tournament with places left waits for (owner, 31 Dec 2026). */}
                {inviting && <a href={lineShareUrl(shareText('text', { name: t.name, url: openOutside(`${siteUrl()}/tournaments/${t.id}`) }))} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-ghost">
                  <Send size={16} aria-hidden="true" /> {shareText('line')}
                </a>}
                <div className="od-buttons">
                  {inviting && <Link href={`/tournaments/${t.id}`} className="ui-btn ui-btn-ghost ui-btn-sm">{shareText('view')}</Link>}
                  {others.map(key => <Link key={key} href={places[key].href} className="ui-btn ui-btn-ghost ui-btn-sm">{places[key].icon} {places[key].text}</Link>)}
                  <Link href={`/dashboard/tournaments/${t.id}/edit`} className="ui-btn ui-btn-ghost ui-btn-sm"><Pencil size={16} aria-hidden="true" /> แก้ไข</Link>
                  {step !== 'open' && <ToggleTournamentStatusButton tournamentId={t.id} status={t.status} />}
                </div>
              </article>
            )
          })}
          <Pagination basePath="/dashboard" page={tournamentsPage} hasNext={tournamentsHasNext} params={{ pending: pendingPage > 1 ? String(pendingPage) : '' }} />
          <Link href="/match-plan" className="ui-btn ui-btn-ghost"><ClipboardPenLine size={18} aria-hidden="true" /> วางแผนก่อนแข่ง</Link>
        </> : (
          <div className="gp-card gp-empty">
            <Trophy size={36} strokeWidth={1.5} aria-hidden="true" />
            <p className="gp-muted">ยังไม่มีรายการแข่งขัน</p>
            <Link href="/dashboard/create" className="ui-btn ui-btn-primary ui-btn-sm"><Plus size={16} aria-hidden="true" /> สร้างรายการแรก</Link>
          </div>
        )}
      </section>

      {/* An empty queue still says where submitted teams will appear (Claude Desktop test, 8 Oct). */}
      {stats.tournaments > 0 && stats.pending === 0 && pendingPage === 1 && (
        <div role="status" className="gp-card gp-empty">
          <b>{tl('dashboardLabels.noPendingTitle')}</b>
          <p className="gp-muted">{tl('dashboardLabels.noPendingText')}</p>
        </div>
      )}
    </GlassPage>
  )
}
