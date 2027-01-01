'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { BellRing } from 'lucide-react'
import { useApiErrorText } from '@/lib/use-api-error-text'
import { postTeamEvent } from './post-team-event'

// Reminds the members who have not answered a session, and their guardians (sql/71 remind_team_event, at most once in
// six hours for a session).
export default function RemindButton({ eventId, label }: { eventId: string; label: string }) {
  const t = useTranslations('teamEvents')
  const errorText = useApiErrorText()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const said = useRef<HTMLParagraphElement>(null)
  // The button is gone once it has done its work, so the focus goes to what was done.
  useEffect(() => { if (message?.ok) said.current?.focus() }, [message])
  const remind = async () => {
    if (busy) return
    setBusy(true); setMessage(null)
    const result = await postTeamEvent('remind', { id: eventId })
    setBusy(false)
    setMessage(result.ok ? { ok: true, text: t('reminded', { count: Number(result.body?.data ?? 0) }) } : { ok: false, text: errorText(result.body, t('remindFailed')) })
  }
  return <>
    {!message?.ok && <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={remind}><BellRing size={18} aria-hidden="true" />{busy ? t('reminding') : label}</button>}
    {message && <p ref={said} tabIndex={-1} role={message.ok ? 'status' : 'alert'} className={message.ok ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
  </>
}
