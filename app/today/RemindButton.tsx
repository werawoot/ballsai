'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { BellRing } from 'lucide-react'
import { useApiErrorText } from '@/lib/use-api-error-text'

// Reminds the members who have not answered a session, and their guardians (sql/71 remind_team_event, at most once in
// six hours for a session).
export default function RemindButton({ eventId, label }: { eventId: string; label: string }) {
  const t = useTranslations('teamEvents')
  const errorText = useApiErrorText()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const remind = async () => {
    if (busy) return
    setBusy(true); setMessage(null)
    const response = await fetch('/api/team-events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remind', data: { id: eventId } }) }).catch(() => null)
    const body = await response?.json().catch(() => null) ?? null
    setBusy(false)
    setMessage(response?.ok ? { ok: true, text: t('reminded', { count: Number(body?.data ?? 0) }) } : { ok: false, text: errorText(body, t('remindFailed')) })
  }
  return <>
    {!message?.ok && <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={remind}><BellRing size={18} aria-hidden="true" />{busy ? t('reminding') : label}</button>}
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
  </>
}
