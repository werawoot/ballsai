'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import ConfirmButton from '@/components/ConfirmButton'
import type { ConsentText, OptionalConsent } from '@/lib/consent'
import { useApiErrorText } from '@/lib/use-api-error-text'
import './consent.css'

// One consent on its own (sql/138): the words, then one button to give it, or, once given, one to take it back. What goes
// with taking it back is said before the second tap.
export default function ConsentChoice({ athleteId, purpose, text, version, given, onSaved }: {
  athleteId: string; purpose: OptionalConsent; text: ConsentText; version: string; given: boolean; onSaved?: (given: boolean) => void
}) {
  const t = useTranslations('consent')
  const tErrors = useTranslations('apiErrors')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  // The button pressed is gone once it is saved, so the focus moves to the title, which says how it stands now.
  const [changed, setChanged] = useState(false)
  const title = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (changed) title.current?.focus({ preventScroll: true }) }, [changed, given])

  const save = async (next: boolean) => {
    setBusy(true); setFailed('')
    const response = await fetch('/api/consents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteId, purpose, given: next, version }) }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string; code?: string } | null
    setBusy(false)
    if (response?.ok) { setChanged(true); onSaved?.(next) }
    else setFailed(errorText(result, tErrors('consentFailed')))
    // The words changed, or somebody else changed it: the page then shows what holds now.
    if (response?.ok || response?.status === 409 || response?.status === 403) router.refresh()
  }

  return <div className="consent-choice" role="group" aria-label={text.title}>
    <p ref={title} tabIndex={-1} className="consent-title"><b>{text.title}</b> <span className={given ? 'is-given' : undefined}>{t(given ? 'given' : changed ? 'withdrawn' : 'optional')}</span></p>
    <p className="consent-body">{text.body}</p>
    {given
      ? <ConfirmButton label={t('withdraw')} question={t(`withdrawQuestion.${purpose}`)} disabled={busy} onConfirm={() => save(false)} />
      : <button type="button" className="gl-btn gl-btn-secondary" disabled={busy} onClick={() => save(true)}>{busy ? t('saving') : t('give')}</button>}
    {failed && <p role="alert" className="consent-failed">{failed}</p>}
  </div>
}
