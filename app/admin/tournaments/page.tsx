import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import Pagination from '@/components/Pagination'
import { parsePage } from '@/lib/pagination'
import { owingSlip, tournamentFilter, waitedDays } from '@/lib/admin-tournaments'
import '../organizers/organizers.css'

// Tournaments and slips across the whole system (owner, 2 Dec 2026, part 3). Three lists, each one
// page at a time: slips waiting for an organizer, oldest first (payments_admin_unconfirmed_queue_idx);
// rejected slips whose team has sent no new one, newest rejection first; and every tournament by start
// date, each with its teams and slips counted in one call (admin_tournament_counts, sql/116). The
// organizer decides a slip on their own dashboard; this page shows who is waiting on whom.
const PAGE_SIZE = 25

type Named = { name: string | null; status?: string | null; organizer_id?: string | null } | null
type PaymentRow = { id: string; team_id: string; tournament_id: string; created_at: string; rejected_at: string | null; rejection_reason: string | null; amount: number | null; teams: Named; tournaments: Named }
type TournamentRow = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; location: string | null; organizer_id: string | null; fee: number | null }
type Counts = { tournament_id: string; teams_total: number; teams_pending: number; teams_confirmed: number; slips_waiting: number; rejected_waiting: number }

export default async function AdminTournamentsPage(props: { searchParams?: Promise<{ wpage?: string; rpage?: string; page?: string; status?: string }> }) {
  const searchParams = (await props.searchParams) ?? {}
  const waitingPage = parsePage(searchParams.wpage)
  const rejectedPage = parsePage(searchParams.rpage)
  const page = parsePage(searchParams.page)
  const filter = tournamentFilter(searchParams.status)
  const db = await createServerSupabaseClient()
  const [t, locale] = await Promise.all([getTranslations('adminTournaments'), getLocale()])
  const date = (at: string | null) => at ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(new Date(at)) : '-'
  const now = new Date()
  const keep = { wpage: searchParams.wpage ?? '', rpage: searchParams.rpage ?? '', page: searchParams.page ?? '', status: filter === 'all' ? '' : filter }

  const columns = 'id, team_id, tournament_id, created_at, rejected_at, rejection_reason, amount, teams(name, status), tournaments(name, organizer_id)'
  const waitingFrom = (waitingPage - 1) * PAGE_SIZE
  const rejectedFrom = (rejectedPage - 1) * PAGE_SIZE
  const from = (page - 1) * PAGE_SIZE
  let tournamentsQuery = db.from('tournaments').select('id, name, status, start_date, end_date, location, organizer_id, fee')
  if (filter !== 'all') tournamentsQuery = tournamentsQuery.eq('status', filter)
  const [waiting, rejected, tournaments] = await Promise.all([
    db.from('payments').select(columns).eq('status', 'pending')
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(waitingFrom, waitingFrom + PAGE_SIZE),
    db.from('payments').select(columns).eq('status', 'rejected')
      .order('rejected_at', { ascending: false }).order('id', { ascending: true }).range(rejectedFrom, rejectedFrom + PAGE_SIZE),
    tournamentsQuery.order('start_date', { ascending: false, nullsFirst: false }).order('id', { ascending: true }).range(from, from + PAGE_SIZE),
  ])
  const waitingRows = (waiting.data ?? []) as unknown as PaymentRow[]
  const rejectedRows = (rejected.data ?? []) as unknown as PaymentRow[]
  const tournamentRows = (tournaments.data ?? []) as TournamentRow[]
  const tournamentPage = tournamentRows.slice(0, PAGE_SIZE)

  // A rejected slip is shown while its team is still pending and has no open slip (SQL105).
  const rejectedPageRows = rejectedRows.slice(0, PAGE_SIZE)
  const rejectedTeams = [...new Set(rejectedPageRows.map(row => row.team_id))]
  const organizerIds = [...new Set([...waitingRows, ...rejectedPageRows].map(row => row.tournaments?.organizer_id).concat(tournamentPage.map(row => row.organizer_id)).filter((id): id is string => Boolean(id)))]
  const [openSlips, counts, organizers] = await Promise.all([
    rejectedTeams.length ? db.from('payments').select('team_id').in('team_id', rejectedTeams).neq('status', 'rejected') : { data: [] as { team_id: string }[] },
    tournamentPage.length ? db.rpc('admin_tournament_counts', { p_ids: tournamentPage.map(row => row.id) }) : { data: [] as Counts[], error: null },
    organizerIds.length ? db.from('profiles').select('id, full_name').in('id', organizerIds) : { data: [] as { id: string; full_name: string | null }[] },
  ])
  const owing = owingSlip(rejectedPageRows.map(row => ({ ...row, teamStatus: row.teams?.status ?? null })), new Set(((openSlips.data ?? []) as { team_id: string }[]).map(row => row.team_id)))
  const countsById = new Map(((counts.data ?? []) as Counts[]).map(row => [row.tournament_id, row]))
  const organizerName = new Map(((organizers.data ?? []) as { id: string; full_name: string | null }[]).map(row => [row.id, row.full_name?.trim() || t('noName')]))
  const who = (id: string | null | undefined) => id ? organizerName.get(id) ?? t('noName') : t('noOrganizer')
  const slip = (row: PaymentRow, extra: React.ReactNode) => <li key={row.id} className="ao-item">
    <p className="ao-org"><b>{row.teams?.name ?? t('noName')}</b> · <Link href={`/tournaments/${row.tournament_id}`}>{row.tournaments?.name ?? '-'}</Link></p>
    <p>{t('organizer')}: {who(row.tournaments?.organizer_id)}{row.amount != null ? ` · ${t('amount', { amount: row.amount })}` : ''}</p>
    {extra}
  </li>

  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>

      <section className="ao-section" aria-labelledby="at-waiting">
        <h2 id="at-waiting">{t('waitingTitle')}</h2>
        <p className="ao-muted">{t('waitingIntro')}</p>
        {waiting.error ? <p className="ao-alert" role="status">{t('loadFailed')}</p>
          : waitingRows.length === 0 ? <p className="ao-muted">{t('waitingEmpty')}</p>
          : <ul className="ao-list">{waitingRows.slice(0, PAGE_SIZE).map(row => slip(row, <p>{t('sent', { date: date(row.created_at) })} · <b>{t('waited', { count: waitedDays(row.created_at, now) })}</b></p>))}</ul>}
        <Pagination basePath="/admin/tournaments" page={waitingPage} hasNext={waitingRows.length > PAGE_SIZE} pageParam="wpage" params={{ ...keep, wpage: '' }} />
      </section>

      <section className="ao-section" aria-labelledby="at-rejected">
        <h2 id="at-rejected">{t('rejectedTitle')}</h2>
        <p className="ao-muted">{t('rejectedIntro')}</p>
        {rejected.error ? <p className="ao-alert" role="status">{t('loadFailed')}</p>
          : owing.length === 0 ? <p className="ao-muted">{t('rejectedEmpty')}</p>
          : <ul className="ao-list">{owing.map(row => slip(row, <>
            <p>{t('rejectedOn', { date: date(row.rejected_at) })}</p>
            {row.rejection_reason && <p className="ao-note">{t('reason')}: {row.rejection_reason}</p>}
          </>))}</ul>}
        <Pagination basePath="/admin/tournaments" page={rejectedPage} hasNext={rejectedRows.length > PAGE_SIZE} pageParam="rpage" params={{ ...keep, rpage: '' }} />
      </section>

      <section className="ao-section" aria-labelledby="at-all">
        <h2 id="at-all">{t('allTitle')}</h2>
        <nav className="ao-actions" aria-label={t('filterLabel')}>
          {(['all', 'open', 'closed'] as const).map(value => <Link key={value} aria-current={filter === value ? 'page' : undefined} className={filter === value ? 'ao-approve' : ''} href={`/admin/tournaments${value === 'all' ? '' : `?status=${value}`}`} style={{ alignItems: 'center', borderRadius: 10, display: 'inline-flex', fontWeight: 800, minHeight: 44, padding: '0 16px', textDecoration: 'none' }}>{t(`filter.${value}`)}</Link>)}
        </nav>
        {counts.error && <p className="ao-alert" role="status">{t('countsNotReady')}</p>}
        {tournaments.error ? <p className="ao-alert" role="status">{t('loadFailed')}</p>
          : tournamentPage.length === 0 ? <p className="ao-muted">{t('allEmpty')}</p>
          : <ul className="ao-list">{tournamentPage.map(row => {
            const c = countsById.get(row.id)
            return <li key={row.id} className="ao-item">
              <p className="ao-org"><Link href={`/tournaments/${row.id}`}><b>{row.name}</b></Link> · {t(`status.${row.status === 'open' || row.status === 'closed' ? row.status : 'other'}`)}</p>
              <p>{date(row.start_date)}{row.end_date && row.end_date !== row.start_date ? ` – ${date(row.end_date)}` : ''}{row.location ? ` · ${row.location}` : ''}</p>
              <p>{t('organizer')}: {who(row.organizer_id)}{row.fee != null ? ` · ${t('fee', { amount: row.fee })}` : ''}</p>
              {c && <p>{t('counts', { total: c.teams_total, confirmed: c.teams_confirmed, pending: c.teams_pending })}
                {c.slips_waiting > 0 && <> · <b>{t('slipsWaiting', { count: c.slips_waiting })}</b></>}
                {c.rejected_waiting > 0 && <> · <b>{t('owing', { count: c.rejected_waiting })}</b></>}</p>}
            </li>
          })}</ul>}
        <Pagination basePath="/admin/tournaments" page={page} hasNext={tournamentRows.length > PAGE_SIZE} params={{ ...keep, page: '' }} />
      </section>
    </main>
  )
}
