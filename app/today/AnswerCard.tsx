'use client'

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useApiErrorText } from '@/lib/use-api-error-text'

// "Can they come?" for one team session (sql/70 respond_team_event, which checks that the caller is the child's
// guardian). Once answered, the page's own read brings the next question, or none. `children` is the session itself.
export default function AnswerCard({ ask, children }: { ask: { eventId: string; athleteId: string; question: string } | null; children: ReactNode }) {
  const t = useTranslations('teamEvents')
  const tg = useTranslations('roleToday.guardian')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [sending, setSending] = useState<'yes' | 'no' | null>(null)
  const [reading, startReading] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const said = useRef<HTMLParagraphElement>(null)
  // The button pressed is gone with its question, so the focus goes to what was done.
  useEffect(() => { if (message?.ok) said.current?.focus() }, [message])

  const answer = async (value: 'yes' | 'no') => {
    if (!ask || sending || reading) return
    setSending(value); setMessage(null)
    const response = await fetch('/api/team-events', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'respond', data: { id: ask.eventId, athleteId: ask.athleteId, answer: value } }),
    }).catch(() => null)
    const body = await response?.json().catch(() => null) ?? null
    setSending(null)
    setMessage(response?.ok ? { ok: true, text: t('answered', { answer: t(value) }) } : { ok: false, text: errorText(body, t('answerFailed')) })
    // A session that closed or was called off meanwhile (409) is asked about no more.
    if (response?.ok || response?.status === 409) startReading(() => router.refresh())
  }

  return <>
    {message?.ok && <p ref={said} tabIndex={-1} role="status" className="gp-ok">{message.text}</p>}
    {ask && <section className="gp-card gp-stack" aria-labelledby="rt-ask">
      <span className="rt-tag">{tg('ask')}</span>
      {children}
      <h2 id="rt-ask" className="rt-question">{ask.question}</h2>
      <div className="rt-two">{(['yes', 'no'] as const).map(value => <button type="button" key={value} className={`ui-btn ${value === 'yes' ? 'ui-btn-primary' : 'ui-btn-ghost'}`} disabled={sending !== null || reading} onClick={() => answer(value)}>{sending === value ? '…' : t(value)}</button>)}</div>
    </section>}
    {message && !message.ok && <p role="alert" className="gp-alert">{message.text}</p>}
  </>
}
