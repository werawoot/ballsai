import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import Pagination from '@/components/Pagination'
import { parsePage } from '@/lib/pagination'
import { LATE_DAYS, STUCK_KINDS, cursorOf, parseCursor, tournamentFilter, waitedDays, type StuckKind, type StuckRow } from '@/lib/admin-tournaments'
import SlipReview from './SlipReview'
import '../organizers/organizers.css'

// Tournaments and slips across the whole system (owner, 2 Dec 2026, part 3: "ทีมที่รอสลิปนานเกิน X วัน
// สลิปที่ถูกปฏิเสธ เพื่อช่วยผู้จัดที่ติดขัด"). Three queues of pending teams, oldest first, each paged in
// the database on (since, team id) by admin_stuck_teams (sql/117): registered with no slip, a slip
// waiting for the organizer, every slip rejected with no new one. Then every tournament by start date
// with its teams and slips counted in one call (admin_tournament_counts). Rows waiting LATE_DAYS or
// more are marked. The organizer decides a slip on their own dashboard; when one is stuck, an admin may
// confirm or reject a waiting slip here, with a reason, through admin_review_payment (sql/118, audited).
const PAGE_SIZE = 25

type TournamentRow = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; location: string | null; organizer_id: string | null; fee: number | null }
type Counts = { tournament_id: string; teams_total: number; teams_pending: number; teams_confirmed: number; slips_waiting: number; rejected_waiting: number }
type Params = { no_slip?: string; waiting?: string; rejected?: string; page?: string; status?: string }

export default async function AdminTournamentsPage(props: { searchParams?: Promise<Params> }) {
  const searchParams = (await props.searchParams) ?? {}
  const page = parsePage(searchParams.page)
  const filter = tournamentFilter(searchParams.status)
  const db = await createServerSupabaseClient()
  const [t, locale] = await Promise.all([getTranslations('adminTournaments'), getLocale()])
  const date = (at: string | null) => at ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(new Date(at)) : '-'
  const money = (amount: number) => new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'th-TH').format(amount)
  const now = new Date()

  const queues = await Promise.all(STUCK_KINDS.map(async kind => {
    const cursor = parseCursor(searchParams[kind])
    const { data, error } = await db.rpc('admin_stuck_teams', { p_kind: kind, p_after_at: cursor?.at ?? null, p_after_id: cursor?.id ?? null, p_limit: PAGE_SIZE + 1 })
    const rows = (data ?? []) as StuckRow[]
    return { kind, cursor, error, rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE }
  }))

  // The waiting slip of each team on the waiting page: one read, at most PAGE_SIZE teams, through the
  // one-open-payment-per-team index (sql/105). A team decided in the meantime simply has none.
  const waitingTeams = queues.find(queue => queue.kind === 'waiting')?.rows.map(row => row.team_id) ?? []
  const waitingPayments = waitingTeams.length
    ? await db.from('payments').select('id, team_id').in('team_id', waitingTeams).eq('status', 'pending')
    : { data: [] as { id: string; team_id: string }[], error: null }
  const paymentOf = new Map(((waitingPayments.data ?? []) as { id: string; team_id: string }[]).map(row => [row.team_id, row.id]))

  const from = (page - 1) * PAGE_SIZE
  let tournamentsQuery = db.from('tournaments').select('id, name, status, start_date, end_date, location, organizer_id, fee')
  if (filter !== 'all') tournamentsQuery = tournamentsQuery.eq('status', filter)
  // start_date desc nulls first, id desc: the (start_date, id) index read backwards.
  const tournaments = await tournamentsQuery.order('start_date', { ascending: false, nullsFirst: true }).order('id', { ascending: false }).range(from, from + PAGE_SIZE)
  const tournamentRows = (tournaments.data ?? []) as TournamentRow[]
  const tournamentPage = tournamentRows.slice(0, PAGE_SIZE)
  const organizerIds = [...new Set(tournamentPage.map(row => row.organizer_id).filter((id): id is string => Boolean(id)))]
  const [counts, organizers] = await Promise.all([
    tournamentPage.length ? db.rpc('admin_tournament_counts', { p_ids: tournamentPage.map(row => row.id) }) : { data: [] as Counts[], error: null },
    organizerIds.length ? db.from('profiles').select('id, full_name').in('id', organizerIds) : { data: [] as { id: string; full_name: string | null }[], error: null },
  ])
  const countsById = new Map(((counts.data ?? []) as Counts[]).map(row => [row.tournament_id, row]))
  const organizerName = new Map(((organizers.data ?? []) as { id: string; full_name: string | null }[]).map(row => [row.id, row.full_name?.trim() || t('noName')]))
  const who = (id: string | null) => !id ? t('noOrganizer') : organizers.error ? t('unknown') : organizerName.get(id) ?? t('noName')

  const keep = (except: keyof Params, value = ''): string => {
    const params = new URLSearchParams()
    for (const key of ['no_slip', 'waiting', 'rejected', 'page', 'status'] as const) {
      const v = key === except ? value : (searchParams[key] ?? '')
      if (v && !(key === 'status' && filter === 'all')) params.set(key, v)
    }
    const query = params.toString()
    return `/admin/tournaments${query ? `?${query}` : ''}`
  }
  const queueText: Record<StuckKind, { title: string; intro: string; empty: string; since: (row: StuckRow) => string }> = {
    no_slip: { title: t('noSlipTitle'), intro: t('noSlipIntro'), empty: t('noSlipEmpty'), since: row => t('registered', { date: date(row.since) }) },
    waiting: { title: t('waitingTitle'), intro: t('waitingIntro'), empty: t('waitingEmpty'), since: row => t('sent', { date: date(row.since) }) },
    rejected: { title: t('rejectedTitle'), intro: t('rejectedIntro'), empty: t('rejectedEmpty'), since: row => t('rejectedOn', { date: date(row.since) }) },
  }

  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro', { days: LATE_DAYS })}</p>
      </header>

      {queues.map(queue => {
        const text = queueText[queue.kind]
        return <section key={queue.kind} className="ao-section" aria-labelledby={`at-${queue.kind}`}>
          <h2 id={`at-${queue.kind}`}>{text.title}</h2>
          <p className="ao-muted">{text.intro}</p>
          {queue.kind === 'waiting' && queue.rows.length > 0 && waitingPayments.error && <p className="ao-alert" role="status">{t('reviewNotReady')}</p>}
          {queue.error ? <p className="ao-alert" role="status">{t(queue.error.code === 'PGRST202' ? 'queuesNotReady' : 'loadFailed')}</p>
            : queue.rows.length === 0 ? <p className="ao-muted">{queue.cursor ? t('noMore') : text.empty}</p>
            : <ul className="ao-list">{queue.rows.map(row => {
              const days = waitedDays(row.since, now)
              return <li key={row.team_id} className="ao-item">
                <p className="ao-org"><b>{row.team_name ?? t('noName')}</b> · {row.tournament_id ? <Link href={`/tournaments/${row.tournament_id}`}>{row.tournament_name ?? '-'}</Link> : '-'}</p>
                <p>{t('organizer')}: {row.organizer_name ?? t('noName')} · {t('coach')}: {row.coach_name ?? t('noName')}</p>
                <p>{text.since(row)} · {days >= LATE_DAYS ? <b className="ao-error">{t('late', { count: days })}</b> : t('waited', { count: days })}{row.amount != null ? ` · ${t('amount', { amount: money(row.amount) })}` : ''}</p>
                {row.rejection_reason && <p className="ao-note">{t('reason')}: {row.rejection_reason}</p>}
                {queue.kind === 'waiting' && paymentOf.has(row.team_id) && <SlipReview paymentId={paymentOf.get(row.team_id)!} teamName={row.team_name ?? t('noName')} />}
              </li>
            })}</ul>}
          <nav className="ao-actions" aria-label={text.title}>
            {queue.cursor && <Link className="ao-page-link" href={keep(queue.kind)}>← {t('fromStart')}</Link>}
            {queue.hasNext && <Link className="ao-page-link" href={keep(queue.kind, cursorOf(queue.rows[queue.rows.length - 1]))}>{t('next')} →</Link>}
          </nav>
        </section>
      })}

      <section className="ao-section" aria-labelledby="at-all">
        <h2 id="at-all">{t('allTitle')}</h2>
        <nav className="ao-actions" aria-label={t('filterLabel')}>
          {(['all', 'open', 'closed'] as const).map(value => <Link key={value} aria-current={filter === value ? 'page' : undefined} className={`ao-page-link${filter === value ? ' is-on' : ''}`} href={`/admin/tournaments${value === 'all' ? '' : `?status=${value}`}`}>{t(`filter.${value}`)}</Link>)}
        </nav>
        {counts.error && <p className="ao-alert" role="status">{t('countsNotReady')}</p>}
        {tournaments.error ? <p className="ao-alert" role="status">{t('loadFailed')}</p>
          : tournamentPage.length === 0 ? <p className="ao-muted">{t('allEmpty')}</p>
          : <ul className="ao-list">{tournamentPage.map(row => {
            const c = countsById.get(row.id)
            return <li key={row.id} className="ao-item">
              <p className="ao-org"><Link href={`/tournaments/${row.id}`}><b>{row.name}</b></Link> · {t(`status.${row.status === 'open' || row.status === 'closed' ? row.status : 'other'}`)}</p>
              <p>{date(row.start_date)}{row.end_date && row.end_date !== row.start_date ? ` – ${date(row.end_date)}` : ''}{row.location ? ` · ${row.location}` : ''}</p>
              <p>{t('organizer')}: {who(row.organizer_id)}{row.fee != null ? ` · ${t('fee', { amount: money(row.fee) })}` : ''}</p>
              {c && <p>{t('counts', { total: c.teams_total, confirmed: c.teams_confirmed, pending: c.teams_pending })}
                {c.slips_waiting > 0 && <> · <b>{t('slipsWaiting', { count: c.slips_waiting })}</b></>}
                {c.rejected_waiting > 0 && <> · <b>{t('owing', { count: c.rejected_waiting })}</b></>}</p>}
            </li>
          })}</ul>}
        <Pagination basePath="/admin/tournaments" page={page} hasNext={tournamentRows.length > PAGE_SIZE} params={{ no_slip: searchParams.no_slip ?? '', waiting: searchParams.waiting ?? '', rejected: searchParams.rejected ?? '', status: filter === 'all' ? '' : filter }} />
      </section>
    </main>
  )
}
