'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { DELETION_LATE_DAYS } from '@/lib/account-deletion'

// days: since the request for an open one, since the close for a closed one.
export type DeletionItem = { id: number; userId: string; email: string; requestedAt: string; days: number; closedAt: string | null }

// Closes an open request and removes the sign-in account in the same step (sql/111, sql/119: refused
// while the athlete data is still there, or when already closed). An account others' records point
// to is locked and stripped of name and email instead; those stay in the closed list, nothing to do.
export default function DeletionQueue({ items, kind }: { items: DeletionItem[]; kind: 'open' | 'closed' }) {
  const t = useTranslations('adminDeletions')
  const apiErrors = useTranslations('apiErrors')
  const router = useRouter()
  const [busy, setBusy] = useState<number | null>(null)
  const [messages, setMessages] = useState<Record<number, string>>({})
  const [copied, setCopied] = useState<number | null>(null)
  const copy = (item: DeletionItem) => navigator.clipboard?.writeText(item.userId).then(() => setCopied(item.id), () => setCopied(null))

  const [notice, setNotice] = useState('')
  const close = async (id: number) => {
    // It cannot be undone, so ask once more.
    if (!window.confirm(t('confirmAsk'))) return
    setNotice('')
    setBusy(id)
    setMessages(current => ({ ...current, [id]: '' }))
    const response = await fetch('/api/admin/deletions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: id }) }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as { code?: string; outcome?: string | null } | null : null
    setBusy(null)
    if (!response?.ok) {
      setMessages(current => ({ ...current, [id]: data?.code && apiErrors.has(data.code as never) ? apiErrors(data.code as never) : apiErrors('requestInvalid') }))
      return
    }
    if (data?.outcome === 'deleted') setNotice(t('doneDeleted'))
    else if (data?.outcome === 'locked') setNotice(t('doneLocked'))
    // Before sql/119 the request closes but no account is removed; say so rather than imply it was.
    else setNotice(t('doneNoRemoval'))
    router.refresh()
  }

  const status = <p role="status" className="ao-muted">{notice}</p>
  if (!items.length) return <>{status}<p className="ao-muted">{kind === 'open' ? t('openEmpty') : t('closedEmpty')}</p></>

  return (
    <>{status}<ul className="ao-list">
      {items.map(item => <li key={item.id} className="ao-item">
        <p className="ao-org"><b>{item.email || t('noEmail')}</b> · {kind === 'open' ? (item.days >= DELETION_LATE_DAYS ? <b className="ao-error">{t('late', { count: item.days })}</b> : t('waited', { count: item.days })) : t('closedAgo', { count: item.days })}</p>
        <p>{t('requested')} {item.requestedAt}{item.closedAt ? ` · ${t('closed')} ${item.closedAt}` : ''}</p>
        <p>{t('accountId')}: <code>{item.userId}</code> <button type="button" className="ao-copy" onClick={() => copy(item)}>{copied === item.id ? t('copied') : t('copy')}</button></p>
        {kind === 'open'
          ? <div className="ao-actions"><button type="button" className="ao-approve" disabled={busy !== null} onClick={() => close(item.id)}>{busy === item.id ? t('closing') : t('close')}</button></div>
          : <p className="ao-note">{t('removeHint')}</p>}
        {messages[item.id] && <p className="ao-error" role="alert">{messages[item.id]}</p>}
      </li>)}
    </ul></>
  )
}
