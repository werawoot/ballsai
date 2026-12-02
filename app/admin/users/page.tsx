import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { accountSearch, accountSearchError, displayName } from '@/lib/admin-accounts'
import OrganizerDecisionList, { type OrganizerItem } from '../organizers/OrganizerDecisionList'
import '../organizers/organizers.css'

// Accounts and roles (owner, 2 Dec 2026; sql/113). An admin finds an account by its full email or
// the start of a name; admin_find_accounts masks every email and writes the search to the audit
// log. Nothing here sets a role: the organizer role comes only from the person's own request
// (owner: "ต้องให้เขากดขอก่อน"), decided at /admin/organizers; an organizer can be revoked here
// with a reason (sql/89). Pages follow the account id (?after=).
const PAGE_SIZE = 25
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Row = {
  id: string
  full_name: string | null
  display_name: string | null
  email_masked: string | null
  role: string
  created_at: string
  has_athlete_profile: boolean
  is_public: boolean
  organizer_request: string | null
  deletion_requested_at: string | null
}

export default async function AdminUsersPage(props: { searchParams?: Promise<{ q?: string; after?: string }> }) {
  const searchParams = (await props.searchParams) ?? {}
  const typed = (searchParams.q ?? '').trim()
  const search = accountSearch(typed)
  const after = searchParams.after && UUID.test(searchParams.after) ? searchParams.after : null
  const [t, locale] = await Promise.all([getTranslations('adminUsers'), getLocale()])
  const date = (at: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(new Date(at))

  let rows: Row[] = []
  let problem: string | null = search.kind === 'invalid' ? 'searchInvalid' : null
  if (search.kind === 'email' || search.kind === 'name') {
    const db = await createServerSupabaseClient()
    const { data, error } = await db.rpc('admin_find_accounts', { p_query: search.query, p_after: after, p_limit: PAGE_SIZE + 1 })
    if (error) problem = accountSearchError(error)
    else rows = (data ?? []) as Row[]
  }
  const shown = rows.slice(0, PAGE_SIZE)
  const hasNext = rows.length > PAGE_SIZE
  const organizers: OrganizerItem[] = shown.filter(row => row.role === 'organizer').map(row => ({
    userId: row.id, name: displayName(row) || t('noName'), email: row.email_masked ?? '', orgName: null, province: null,
  }))
  const roleText = (role: string) => t.has(`roles.${role}` as never) ? t(`roles.${role}` as never) : role
  const nextHref = `/admin/users?${new URLSearchParams({ q: typed, after: shown.at(-1)?.id ?? '' })}`

  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>
      <form className="ao-search" method="get" action="/admin/users" role="search">
        <label htmlFor="au-q">{t('searchLabel')}</label>
        <div>
          <input id="au-q" name="q" defaultValue={typed} autoComplete="off" maxLength={254} />
          <button type="submit">{t('search')}</button>
          {typed && <a href="/admin/users">{t('searchClear')}</a>}
        </div>
        <p className="ao-muted">{t('searchHint')}</p>
      </form>
      {problem && <p className="ao-error" role="status">{t(problem as never)}</p>}
      {search.kind !== 'none' && !problem && <section className="ao-section" aria-labelledby="au-results">
        <h2 id="au-results">{t('results')}</h2>
        {shown.length === 0
          ? <p className="ao-muted">{t('empty')}</p>
          : <ul className="ao-list">
            {shown.map(row => <li key={row.id} className="ao-item">
              <p className="ao-org"><b>{displayName(row) || t('noName')}</b> · {row.email_masked ?? t('noEmail')}</p>
              <p>{t('role')}: <b>{roleText(row.role)}</b> · {t('joined')} {date(row.created_at)}</p>
              <p>{row.has_athlete_profile ? (row.is_public ? t('athletePublic') : t('athletePrivate')) : t('noAthlete')}
                {row.organizer_request ? ` · ${t('organizerRequest')}: ${t.has(`requestStatus.${row.organizer_request}` as never) ? t(`requestStatus.${row.organizer_request}` as never) : row.organizer_request}` : ''}</p>
              {row.organizer_request === 'pending' && <p><Link href="/admin/organizers">{t('decideRequest')} →</Link></p>}
              {row.deletion_requested_at && <p className="ao-note">{t('deletionOpen', { date: date(row.deletion_requested_at) })} <Link href="/admin/deletions">{t('openDeletions')} →</Link></p>}
              <p className="ao-muted">{t('accountId')}: <code>{row.id}</code></p>
            </li>)}
          </ul>}
        {hasNext && <p><Link href={nextHref}>{t('next')} →</Link></p>}
      </section>}
      {organizers.length > 0 && <section className="ao-section" aria-labelledby="au-organizers">
        <h2 id="au-organizers">{t('organizersTitle')}</h2>
        <p className="ao-muted">{t('revokeHint')}</p>
        <OrganizerDecisionList organizers={organizers} />
      </section>}
    </main>
  )
}
