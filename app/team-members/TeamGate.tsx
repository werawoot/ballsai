'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase'
import { birthDateIssue, thaiDate } from '@/lib/athlete-private'

// What a person still needs before joining a team (ADR-017 decision 24, sql/134), one thing at a time with
// one button: their birth date, or under 11 a guardian's confirmation. Used by the join link and by an
// invitation; both ask again by themselves once the step is done.

/** The birth date, and the name when the profile has none. Saved on the person's own profile. */
export function BirthDateStep({ userId, asksName, submit, onSaved }: { userId: string; asksName?: boolean; submit: string; onSaved: (birthDate: string) => unknown }) {
  const t = useTranslations('teamGate')
  const tj = useTranslations('joinPage')
  const id = useId()
  const [birthDate, setBirthDate] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const wrong = birthDate !== '' && birthDateIssue(birthDate, thaiDate(new Date())) !== null
  const cleanName = name.trim().replace(/\s+/g, ' ')
  const ready = birthDate !== '' && !wrong && (!asksName || cleanName.length >= 2)

  const save = async () => {
    if (busy || !ready) return
    setBusy(true); setFailed(false)
    const { error } = await createClient().from('athlete_profiles').update({ birth_date: birthDate, ...(asksName ? { display_name: cleanName } : {}) }).eq('user_id', userId)
    if (error) setFailed(true)
    else await onSaved(birthDate)
    setBusy(false)
  }

  return <form method="post" className="ui-card tg" onSubmit={event => { event.preventDefault(); void save() }}>
    <h2>{t(asksName ? 'nameTitle' : 'birthTitle')}</h2>
    <p>{t('birthText')}</p>
    {asksName && <label className="ui-field"><span>{tj('nameLabel')}</span>
      <input autoComplete="name" minLength={2} maxLength={60} required value={name} onChange={event => setName(event.target.value)} /></label>}
    <label className="ui-field"><span>{t('birthLabel')}</span>
      <input type="date" autoComplete="bday" required value={birthDate} aria-describedby={`${id}-hint`} aria-invalid={wrong || undefined} onChange={event => { setBirthDate(event.target.value); setFailed(false) }} /></label>
    <small id={`${id}-hint`} className={wrong ? 'is-wrong' : undefined}>{t(wrong ? 'birthWrong' : 'birthPrivate')}</small>
    {failed && <p className="tp-alert" role="alert">{t('birthFailed')}</p>}
    <button type="submit" className="ui-btn ui-btn-primary" disabled={busy || !ready}>{busy ? t('saving') : submit}</button>
  </form>
}

/** How a guardian confirms, through the link that already exists (/guardian, sql/21). `back`: where the person goes on joining
 * once they have accepted it there. */
export function GuardianStep({ userId, email, requested: sentAlready = false, back, onAccepted }: { userId: string; email: string; requested?: boolean; back: string; onAccepted: () => unknown }) {
  const t = useTranslations('teamGate')
  const [requested, setRequested] = useState(sentAlready)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<'notYet' | 'checkFailed' | null>(null)

  const check = async () => {
    if (busy) return
    setBusy(true); setNote(null)
    const { data, error } = await createClient().from('guardian_links').select('status').eq('athlete_id', userId).in('status', ['accepted', 'pending'])
    const has = (status: string) => (data ?? []).some(link => link.status === status)
    if (error) setNote('checkFailed')
    else if (has('accepted')) await onAccepted()
    else if (has('pending')) setRequested(true)
    else setNote('notYet')
    setBusy(false)
  }

  return <section className="ui-card tg">
    <h2>{t('guardianTitle')}</h2>
    {requested
      ? <>
          <p role="status">{t('requested')}</p>
          <Link className="ui-btn ui-btn-primary" href={`/guardian?next=${encodeURIComponent(back)}`}>{t('accept')}</Link>
        </>
      : <>
          <p>{t('guardianText')}</p>
          <ol>
            <li><span>{t('step1')}</span></li>
            <li><span>{t('step2')}<b>{email}</b></span></li>
            <li><span>{t('step3')}</span></li>
          </ol>
          {note && <p className="tp-alert" role="alert">{t(note, { email })}</p>}
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={check}>{t(busy ? 'checking' : 'check')}</button>
        </>}
    <Link className="tg-quiet" href="/profile/edit">{t('wrongDate')}</Link>
  </section>
}
