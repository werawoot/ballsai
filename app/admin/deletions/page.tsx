import { getLocale, getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import Pagination from '@/components/Pagination'
import { parsePage } from '@/lib/pagination'
import { daysWaiting, emailSearch, maskEmail } from '@/lib/account-deletion'
import DeletionQueue, { type DeletionItem } from './DeletionQueue'
import '../organizers/organizers.css'

// The PDPA deletion queue (owner, 2 Dec 2026; sql/111). Two lists, each one page at a time:
// open requests, oldest first, which an admin closes once the athlete data is gone; and closed
// requests whose sign-in account still exists (the row is removed with the account, ON DELETE
// CASCADE), which the admin removes by hand in Supabase Auth. Emails show partly hidden; an admin
// finds one request by its full email (?q=).
const PAGE_SIZE = 25

type Row = { id: number; user_id: string; email: string | null; requested_at: string; completed_at: string | null }

export default async function AdminDeletionsPage(props: { searchParams?: Promise<{ page?: string; cpage?: string; q?: string }> }) {
  const searchParams = (await props.searchParams) ?? {}
  const page = parsePage(searchParams.page)
  const closedPage = parsePage(searchParams.cpage)
  const db = await createServerSupabaseClient()
  const [t, locale] = await Promise.all([getTranslations('adminDeletions'), getLocale()])
  const from = (page - 1) * PAGE_SIZE
  const closedFrom = (closedPage - 1) * PAGE_SIZE
  const typed = (searchParams.q ?? '').trim()
  const email = emailSearch(typed)
  const columns = 'id, user_id, email, requested_at, completed_at'
  const requests = () => {
    const query = db.from('account_deletion_requests').select(columns)
    return email ? query.ilike('email', email) : query
  }
  const [open, closed] = await Promise.all([
    requests().is('completed_at', null)
      .order('requested_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE_SIZE),
    requests().not('completed_at', 'is', null)
      .order('completed_at', { ascending: true }).order('id', { ascending: true }).range(closedFrom, closedFrom + PAGE_SIZE),
  ])
  const date = (at: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(at))
  const now = new Date()
  const item = (row: Row): DeletionItem => ({
    id: row.id,
    userId: row.user_id,
    email: maskEmail(row.email),
    requestedAt: date(row.requested_at),
    days: daysWaiting(row.completed_at ?? row.requested_at, now),
    closedAt: row.completed_at ? date(row.completed_at) : null,
  })
  const openRows = ((open.data ?? []) as Row[])
  const closedRows = ((closed.data ?? []) as Row[])

  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>
      <ol className="ao-note" style={{ margin: '14px 0 0', paddingLeft: 28 }}>
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
        <li>{t('step3')}</li>
      </ol>
      <form className="ao-search" method="get" action="/admin/deletions" role="search">
        <label htmlFor="ad-q">{t('searchLabel')}</label>
        <div>
          <input id="ad-q" name="q" type="email" defaultValue={typed} autoComplete="off" />
          <button type="submit">{t('search')}</button>
          {typed && <a href="/admin/deletions">{t('searchClear')}</a>}
        </div>
        {typed && !email && <p className="ao-error" role="status">{t('searchInvalid')}</p>}
      </form>
      {open.error
        ? <p className="ao-alert" role="status">{t('notReady')}</p>
        : <>
          <section className="ao-section" aria-labelledby="ad-open">
            <h2 id="ad-open">{t('openTitle')}</h2>
            <DeletionQueue items={openRows.slice(0, PAGE_SIZE).map(item)} kind="open" />
            <Pagination basePath="/admin/deletions" page={page} hasNext={openRows.length > PAGE_SIZE} params={{ cpage: searchParams.cpage ?? '', q: typed }} />
          </section>
          <section className="ao-section" aria-labelledby="ad-closed">
            <h2 id="ad-closed">{t('closedTitle')}</h2>
            <p className="ao-muted">{t('closedIntro')}</p>
            <DeletionQueue items={closedRows.slice(0, PAGE_SIZE).map(item)} kind="closed" />
            <Pagination basePath="/admin/deletions" page={closedPage} hasNext={closedRows.length > PAGE_SIZE} pageParam="cpage" params={{ page: searchParams.page ?? '', q: typed }} />
          </section>
        </>}
    </main>
  )
}
