'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

export type DeletionItem = { id: number; userId: string; email: string; requestedAt: string; days: number; closedAt: string | null }

// Closes an open request (sql/111 refuses one whose athlete data is still there, or one already
// closed) and, for a closed one, shows the account id to remove in Supabase Auth.
export default function DeletionQueue({ items, kind }: { items: DeletionItem[]; kind: 'open' | 'closed' }) {
  const t = useTranslations('adminDeletions')
  const apiErrors = useTranslations('apiErrors')
  const router = useRouter()
  const [busy, setBusy] = useState<number | null>(null)
  const [messages, setMessages] = useState<Record<number, string>>({})

  const close = async (id: number) => {
    setBusy(id)
    setMessages(current => ({ ...current, [id]: '' }))
    const response = await fetch('/api/admin/deletions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: id }) }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as { code?: string } | null : null
    setBusy(null)
    if (!response?.ok) {
      setMessages(current => ({ ...current, [id]: data?.code && apiErrors.has(data.code as never) ? apiErrors(data.code as never) : apiErrors('requestInvalid') }))
      return
    }
    router.refresh()
  }

  if (!items.length) return <p className="ao-muted">{kind === 'open' ? t('openEmpty') : t('closedEmpty')}</p>

  return (
    <ul className="ao-list">
      {items.map(item => <li key={item.id} className="ao-item">
        <p className="ao-org"><b>{item.email || t('noEmail')}</b> · {t('waited', { count: item.days })}</p>
        <p>{t('requested')} {item.requestedAt}{item.closedAt ? ` · ${t('closed')} ${item.closedAt}` : ''}</p>
        <p>{t('accountId')}: <code>{item.userId}</code></p>
        {kind === 'open'
          ? <div className="ao-actions"><button type="button" className="ao-approve" disabled={busy !== null} onClick={() => close(item.id)}>{busy === item.id ? t('closing') : t('close')}</button></div>
          : <p className="ao-note">{t('removeHint')}</p>}
        {messages[item.id] && <p className="ao-error" role="alert">{messages[item.id]}</p>}
      </li>)}
    </ul>
  )
}
