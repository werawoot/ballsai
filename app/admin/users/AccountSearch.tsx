'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { accountSearch, displayName, type AccountRow } from '@/lib/admin-accounts'
import OrganizerDecisionList, { type OrganizerItem } from '../organizers/OrganizerDecisionList'

type Answer = { rows: AccountRow[]; hasNext: boolean; orgs: Record<string, { orgName: string; province: string }> }

// The search sends the query by POST (/api/admin/accounts), so a typed email never sits in the URL.
// Pages follow the account id; "back" walks the ids already seen.
export default function AccountSearch() {
  const t = useTranslations('adminUsers')
  const locale = useLocale()
  const [typed, setTyped] = useState('')
  const [sent, setSent] = useState('')
  const [pages, setPages] = useState<(string | null)[]>([null])
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async (query: string, after: string | null, stack: (string | null)[]) => {
    const search = accountSearch(query)
    if (search.kind === 'none') return
    if (search.kind === 'invalid') { setProblem('searchInvalid'); setAnswer(null); return }
    setBusy(true)
    setProblem(null)
    const response = await fetch('/api/admin/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: search.query, after }) }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as (Answer & { problem?: string }) | null : null
    setBusy(false)
    if (!response?.ok || !data?.rows) { setProblem(data?.problem ?? 'failed'); setAnswer(null); return }
    setSent(search.query)
    setPages(stack)
    setAnswer(data)
  }
  const date = (at: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(new Date(at))
  const roleText = (role: string) => t.has(`roles.${role}` as never) ? t(`roles.${role}` as never) : role
  const statusText = (status: string) => t.has(`requestStatus.${status}` as never) ? t(`requestStatus.${status}` as never) : status
  const rows = answer?.rows ?? []
  const organizers: OrganizerItem[] = rows.filter(row => row.role === 'organizer').map(row => ({
    userId: row.id, name: displayName(row) || t('noName'), email: row.email_masked ?? '',
    orgName: answer?.orgs[row.id]?.orgName ?? null, province: answer?.orgs[row.id]?.province ?? null,
  }))
  const current = pages[pages.length - 1]

  return <>
    <form className="ao-search" method="post" role="search" onSubmit={event => { event.preventDefault(); load(typed, null, [null]) }}>
      <label htmlFor="au-q">{t('searchLabel')}</label>
      <div>
        <input id="au-q" value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" maxLength={254} />
        <button type="submit" disabled={busy}>{busy ? t('searching') : t('search')}</button>
      </div>
      <p className="ao-muted">{t('searchHint')}</p>
    </form>
    {problem && <p className="ao-error" role="status">{t(problem as never)}</p>}
    {answer && <section className="ao-section" aria-labelledby="au-results" aria-busy={busy}>
      <h2 id="au-results">{t('results')}</h2>
      {rows.length === 0
        ? <p className="ao-muted">{t('empty')}</p>
        : <ul className="ao-list">
          {rows.map(row => <li key={row.id} className="ao-item">
            <p className="ao-org"><b>{displayName(row) || t('noName')}</b> · {row.email_masked ?? t('noEmail')}</p>
            <p>{t('role')}: <b>{roleText(row.role)}</b> · {t('joined')} {date(row.created_at)}</p>
            <p>{row.has_athlete_profile ? (row.is_public ? t('athletePublic') : t('athletePrivate')) : t('noAthlete')}
              {row.organizer_request ? ` · ${t('organizerRequest')}: ${statusText(row.organizer_request)}` : ''}</p>
            {row.has_athlete_profile && <p>{!row.birth_date_set ? t('noBirthDate') : row.is_minor ? (row.guardian_consent_recorded ? t('minorConsent') : t('minorNoConsent')) : t('adult')}</p>}
            {row.organizer_request === 'pending' && <p><Link href="/admin/organizers">{t('decideRequest')} →</Link></p>}
            {row.deletion_requested_at && <p className="ao-note">{t('deletionOpen', { date: date(row.deletion_requested_at) })} <Link href={`/admin/deletions?user=${row.id}`}>{t('openDeletions')} →</Link></p>}
            <p className="ao-muted">{t('accountId')}: <code>{row.id}</code></p>
          </li>)}
        </ul>}
      <div className="ao-actions">
        {pages.length > 1 && <button type="button" disabled={busy} onClick={() => load(sent, pages[pages.length - 2], pages.slice(0, -1))}>← {t('previous')}</button>}
        {answer.hasNext && <button type="button" disabled={busy} onClick={() => load(sent, rows.at(-1)!.id, [...pages, rows.at(-1)!.id])}>{t('next')} →</button>}
      </div>
    </section>}
    {organizers.length > 0 && <section className="ao-section" aria-labelledby="au-organizers">
      <h2 id="au-organizers">{t('organizersTitle')}</h2>
      <p className="ao-muted">{t('revokeHint')}</p>
      <OrganizerDecisionList organizers={organizers} onChanged={() => load(sent, current, pages)} />
    </section>}
  </>
}
