'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { ACCOUNT_FILTERS, accountSearch, availableActions, displayName, type AccountAction, type AccountControls, type AccountFilter, type AccountRow } from '@/lib/admin-accounts'
import OrganizerDecisionList, { type OrganizerItem } from '../organizers/OrganizerDecisionList'

type Answer = {
  rows: AccountRow[]; hasNext: boolean; orgs: Record<string, { orgName: string; province: string }>
  controls: Record<string, AccountControls>; controlsReady: boolean; viewerId: string
}
// Where a page starts: a list page after the last account seen (newest first), a search page after an id.
type Cursor = { created: string; id: string } | string | null

async function fetchPage(query: string, filter: AccountFilter, cursor: Cursor) {
  const body = query
    ? { query, after: typeof cursor === 'string' ? cursor : null }
    : { filter, before: cursor && typeof cursor === 'object' ? cursor : null }
  const response = await fetch('/api/admin/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const data = response ? await response.json().catch(() => null) as (Answer & { problem?: string }) | null : null
  return { data, ok: Boolean(response?.ok) }
}

// Every account, newest first, a page at a time, by role or state, or a search by full email or the
// start of a name. Queries go by POST (/api/admin/accounts), so a typed email never sits in the URL.
// Each account shows what an admin can do to it (sql/120; owner, 4 Dec 2026): suspend or lift, hide
// an athlete profile or unhide it, make a user an organizer; always with a reason.
export default function AccountSearch() {
  const t = useTranslations('adminUsers')
  const locale = useLocale()
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<AccountFilter>('all')
  const [pages, setPages] = useState<Cursor[]>([null])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [acting, setActing] = useState<string | null>(null)
  const [notices, setNotices] = useState<Record<string, { ok: boolean; text: string }>>({})
  // Only the newest request may change the page: a slower, older answer is dropped.
  const latest = useRef(0)
  // The view on screen now (query, filter, pages), for a reload after an action.
  const view = useRef<{ query: string; filter: AccountFilter; pages: Cursor[] }>({ query: '', filter: 'all', pages: [null] })

  // Shows a page's answer; also the first page, which the effect fetches before any state changes.
  const apply = useCallback((ticket: number, data: (Answer & { problem?: string }) | null, ok: boolean, nextQuery: string, nextFilter: AccountFilter, stack: Cursor[]) => {
    if (ticket !== latest.current) return
    setBusy(false)
    if (!ok || !data?.rows) { setProblem(data?.problem ?? 'failed'); setAnswer(null); return }
    setProblem(null)
    view.current = { query: nextQuery, filter: nextFilter, pages: stack }
    setQuery(nextQuery)
    setFilter(nextFilter)
    setPages(stack)
    setAnswer(data)
  }, [])
  const keepNotices = useRef(false)
  const load = useCallback(async (nextQuery: string, nextFilter: AccountFilter, stack: Cursor[]) => {
    const ticket = ++latest.current
    setBusy(true)
    // A notice belongs to the view it was made in; an action's own reload keeps it.
    if (!keepNotices.current) setNotices({})
    keepNotices.current = false
    const { data, ok } = await fetchPage(nextQuery, nextFilter, stack[stack.length - 1])
    apply(ticket, data, ok, nextQuery, nextFilter, stack)
  }, [apply])

  useEffect(() => {
    let live = true
    const ticket = ++latest.current
    void fetchPage('', 'all', null).then(({ data, ok }) => { if (live) apply(ticket, data, ok, '', 'all', [null]) })
    return () => { live = false }
  }, [apply])

  const search = () => {
    const parsed = accountSearch(typed)
    if (parsed.kind === 'none') return load('', filter, [null])
    if (parsed.kind === 'invalid') { setProblem('searchInvalid'); return Promise.resolve() }
    return load(parsed.query, filter, [null])
  }
  const reload = () => { keepNotices.current = true; return load(view.current.query, view.current.filter, view.current.pages) }
  const act = async (row: AccountRow, action: AccountAction) => {
    const key = `${row.id}:${action}`
    setActing(key)
    const response = await fetch('/api/admin/accounts/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: row.id, action, reason: reasons[key] ?? '' }) }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as { problem?: string } | null : null
    setActing(null)
    if (!response?.ok) {
      const key2 = data?.problem && t.has(`actionProblems.${data.problem}` as never) ? `actionProblems.${data.problem}` : 'actionProblems.failed'
      setNotices(current => ({ ...current, [row.id]: { ok: false, text: t(key2 as never) } }))
      return
    }
    setReasons(current => ({ ...current, [key]: '' }))
    setNotices(current => ({ ...current, [row.id]: { ok: true, text: t(`actionDone.${action}`) } }))
    await reload()
  }

  const date = (at: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(new Date(at))
  const roleText = (role: string) => t.has(`roles.${role}` as never) ? t(`roles.${role}` as never) : role
  const statusText = (status: string) => t.has(`requestStatus.${status}` as never) ? t(`requestStatus.${status}` as never) : status
  const rows = answer?.rows ?? []
  const organizers: OrganizerItem[] = rows.filter(row => row.role === 'organizer').map(row => ({
    userId: row.id, name: displayName(row) || t('noName'), email: row.email_masked ?? '',
    orgName: answer?.orgs[row.id]?.orgName ?? null, province: answer?.orgs[row.id]?.province ?? null,
  }))
  const nextCursor = (): Cursor => {
    const last = rows.at(-1)
    if (!last) return null
    return query ? last.id : { created: last.created_at, id: last.id }
  }

  return <>
    <form className="ao-search" method="post" role="search" onSubmit={event => { event.preventDefault(); void search() }}>
      <label htmlFor="au-q">{t('searchLabel')}</label>
      <div>
        <input id="au-q" value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" maxLength={254} />
        <button type="submit" disabled={busy}>{busy ? t('searching') : t('search')}</button>
      </div>
      <p className="ao-muted">{t('searchHint')}</p>
    </form>

    {!query && <div className="au-filters" role="group" aria-label={t('filterLabel')}>
      {ACCOUNT_FILTERS.map(item => <button key={item} type="button" aria-pressed={filter === item} disabled={busy || acting !== null} onClick={() => load('', item, [null])}>{t(`filters.${item}`)}</button>)}
    </div>}
    {query && <p className="ao-muted">{t('searchingFor')} <button type="button" className="au-link" onClick={() => { setTyped(''); void load('', filter, [null]) }}>{t('searchClear')}</button></p>}

    {problem && <p className="ao-error" role="status">{t(problem as never)}</p>}
    {answer && !answer.controlsReady && <p className="ao-note" role="status">{t('controlsNotReady')}</p>}
    {answer && <section className="ao-section" aria-labelledby="au-results" aria-busy={busy}>
      <h2 id="au-results">{query ? t('results') : t('listTitle')}</h2>
      {rows.length === 0
        ? <p className="ao-muted">{t('empty')}</p>
        : <ul className="ao-list">
          {rows.map(row => {
            const controls = answer.controls[row.id]
            const actions = availableActions(row, controls, answer.viewerId)
            const notice = notices[row.id]
            return <li key={row.id} className="ao-item">
              <p className="ao-org"><b>{displayName(row) || t('noName')}</b> · {row.email_masked ?? t('noEmail')}</p>
              {(controls?.suspended_at || controls?.profile_hidden_at) && <p className="au-flags">
                {controls.suspended_at && <span className="au-flag is-red">{t('suspendedSince', { date: date(controls.suspended_at) })}</span>}
                {controls.profile_hidden_at && <span className="au-flag is-amber">{t('hiddenSince', { date: date(controls.profile_hidden_at) })}</span>}
              </p>}
              {controls?.suspension_reason && <p className="ao-note">{t('suspendedWhy')}: {controls.suspension_reason}</p>}
              {controls?.profile_hidden_reason && <p className="ao-note">{t('hiddenWhy')}: {controls.profile_hidden_reason}</p>}
              <p>{t('role')}: <b>{roleText(row.role)}</b> · {t('joined')} {date(row.created_at)}</p>
              <p>{row.has_athlete_profile ? (row.is_public ? t('athletePublic') : t('athletePrivate')) : t('noAthlete')}
                {row.organizer_request ? ` · ${t('organizerRequest')}: ${statusText(row.organizer_request)}` : ''}</p>
              {row.has_athlete_profile && <p>{!row.birth_date_set ? t('noBirthDate') : row.is_minor ? (row.guardian_consent_recorded ? t('minorConsent') : t('minorNoConsent')) : t('adult')}</p>}
              {row.organizer_request === 'pending' && <p><Link href="/admin/organizers">{t('decideRequest')} →</Link></p>}
              {row.deletion_requested_at && <p className="ao-note">{t('deletionOpen', { date: date(row.deletion_requested_at) })} <Link href={`/admin/deletions?user=${row.id}`}>{t('openDeletions')} →</Link></p>}
              {controls?.account_closed && <p className="ao-muted">{t('accountClosed')}</p>}
              {actions.map(action => {
                const key = `${row.id}:${action}`
                const reason = reasons[key] ?? ''
                return <details key={action} className="au-action">
                  <summary>{t(`actions.${action}.label`)}</summary>
                  <p className="ao-muted">{t(`actions.${action}.effect`)}</p>
                  <label htmlFor={`au-reason-${key}`}>{t('reasonLabel')}</label>
                  <input id={`au-reason-${key}`} value={reason} maxLength={500} onChange={event => setReasons(current => ({ ...current, [key]: event.target.value }))} />
                  <div className="ao-actions">
                    <button type="button" className={action === 'suspend' || action === 'hide' ? 'ao-decline' : 'ao-approve'} disabled={acting !== null || reason.trim().length < 3} onClick={() => act(row, action)}>
                      {acting === key ? t('working') : t(`actions.${action}.confirm`)}
                    </button>
                  </div>
                </details>
              })}
              {notice && <p className={notice.ok ? 'ao-muted' : 'ao-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
              <p className="ao-muted">{t('accountId')}: <code>{row.id}</code></p>
            </li>
          })}
        </ul>}
      <div className="ao-actions">
        {pages.length > 1 && <button type="button" disabled={busy} onClick={() => load(query, filter, pages.slice(0, -1))}>← {t('previous')}</button>}
        {answer.hasNext && <button type="button" disabled={busy} onClick={() => load(query, filter, [...pages, nextCursor()])}>{t('next')} →</button>}
      </div>
    </section>}
    {organizers.length > 0 && <section className="ao-section" aria-labelledby="au-organizers">
      <h2 id="au-organizers">{t('organizersTitle')}</h2>
      <p className="ao-muted">{t('revokeHint')}</p>
      <OrganizerDecisionList organizers={organizers} onChanged={reload} />
    </section>}
  </>
}
