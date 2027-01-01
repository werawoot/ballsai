'use client'

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useApiErrorText } from '@/lib/use-api-error-text'
import { postTeamEvent } from './post-team-event'

// "Can they come?" for one team session (sql/70 respond_team_event, which checks that the caller is the child's
// guardian). Once answered, the page's own read brings the next question, or none. `children` is the session itself.
export default function AnswerCard({ ask, children }: { ask: { eventId: string; athleteId: string; name: string; session: string } | null; children: ReactNode }) {
  const t = useTranslations('teamEvents')
  const tg = useTranslations('roleToday.guardian')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [sending, setSending] = useState(false)
  const [reading, startReading] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const said = useRef<HTMLParagraphElement>(null)
  // The button pressed is gone with its question, so the focus goes to what was done.
  useEffect(() => { if (message?.ok) said.current?.focus() }, [message])

  const answer = async (value: 'yes' | 'no') => {
    if (!ask || sending || reading) return
    setSending(true); setMessage(null)
    const result = await postTeamEvent('respond', { id: ask.eventId, athleteId: ask.athleteId, answer: value })
    setSending(false)
    // The next question may be about another session or child, so what was answered is named.
    setMessage(result.ok ? { ok: true, text: tg('said', { name: ask.name, session: ask.session, answer: t(value) }) } : { ok: false, text: errorText(result.body, t('answerFailed')) })
    // A session that closed or was called off meanwhile (409) is asked about no more.
    if (result.ok || result.status === 409) startReading(() => router.refresh())
  }

  return <>
    {message?.ok && <p ref={said} tabIndex={-1} role="status" className="gp-ok">{message.text}</p>}
    {ask && <section className="gp-card gp-stack" aria-labelledby="rt-ask">
      <span className="rt-tag">{tg('ask')}</span>
      {children}
      <h2 id="rt-ask" className="rt-question">{tg('question', { name: ask.name })}</h2>
      <div className="rt-two">{(['yes', 'no'] as const).map(value => <button type="button" key={value} className={`ui-btn ${value === 'yes' ? 'ui-btn-primary' : 'ui-btn-ghost'}`} disabled={sending || reading} aria-busy={sending} onClick={() => answer(value)}>{t(value)}</button>)}</div>
    </section>}
    {message && !message.ok && <p role="alert" className="gp-alert">{message.text}</p>}
  </>
}
