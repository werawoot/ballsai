'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Bell } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { changeTime, keepPhone, phoneState, REMINDER_DEFAULT, REMINDER_TIMES, turnOff, turnOn, whyNot, type PhoneState, type Reminder } from '@/lib/training/reminder'
import './training-reminder.css'

// The training reminder (owner, 27 Dec 2026; ADR-017 decision 21): offered after the first session, on /today for the
// athlete and on the child's page for a guardian of an under-11. Once closed it is one quiet button, and once on it is
// one line with the time, so it can always be changed or turned off. After three reminders with no training it asks.
// `children` is what stands here when there is nothing to offer: one offer at a time.
const CLOSED = 'doensai.reminder'
const watchers = new Set<() => void>()
const watch = (changed: () => void) => { watchers.add(changed); return () => { watchers.delete(changed) } }
let closedNow = false
const isClosed = () => { try { return closedNow || window.localStorage.getItem(CLOSED) !== null } catch { return closedNow } }
const close = () => { closedNow = true; try { window.localStorage.setItem(CLOSED, 'closed') } catch { /* closed for this visit */ } watchers.forEach(changed => changed()) }

export default function TrainingReminder({ userId, athleteId, reminder: first, offer, children }: {
  userId: string; athleteId: string; reminder: Reminder | null; offer: boolean; children?: ReactNode
}) {
  const t = useTranslations('reminder')
  const locale = useLocale()
  const [reminder, setReminder] = useState(first)
  const [at, setAt] = useState(first?.at ?? REMINDER_DEFAULT)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<'on' | 'off' | 'changed' | 'denied' | 'default' | 'failed' | null>(null)
  const phone = useSyncExternalStore<PhoneState | null>(watch, phoneState, () => null)
  const closed = useSyncExternalStore(watch, isClosed, () => true)
  const guardian = reminder?.role === 'guardian'
  const key = reminder?.key ?? null
  const running = Boolean(reminder?.at) && !reminder?.paused
  const words = { title: t('push.title'), body: t('push.body'), lang: locale }
  const what = (time: string) => ({ client: createClient(), userId, athleteId, at: time })

  // Once a visit: the phone that said yes is still the one the database knocks on.
  const kept = useRef(false)
  useEffect(() => {
    if (kept.current || !running || !key || phone !== 'granted') return
    kept.current = true
    keepPhone({ key, words }, what(reminder!.at!), reminder!.since ?? '').catch(() => {})
  })
  // What was tapped is gone from the page: focus goes to what took its place (WCAG 2.4.3), which is then read out.
  const [moved, setMoved] = useState(0)
  useEffect(() => { if (moved) document.getElementById('rm-here')?.focus() }, [moved])
  const show = (shown: boolean) => { setOpen(shown); setSaid(null); setMoved(n => n + 1) }

  if (!reminder || !key || reminder.role === 'none' || phone === null) return children
  if (reminder.role === 'guardian_first') return <>{offer && !reminder.guarded && <p className="rm-line">{t('childWaits')}</p>}{children}</>

  const run = async (work: () => Promise<Reminder | 'denied' | 'default'>, done: 'on' | 'off' | 'changed') => {
    if (busy) return
    setBusy(true); setSaid(null)
    try {
      const now = await work()
      if (typeof now === 'string') setSaid(now)
      else { setReminder(now); setAt(now.at ?? REMINDER_DEFAULT); setOpen(false); setSaid(done) }
    } catch { setSaid('failed') } finally { setBusy(false); setMoved(n => n + 1); watchers.forEach(changed => changed()) }
  }
  const start = () => run(() => turnOn({ key, words }, what(at)), 'on')
  const stop = () => run(() => turnOff(createClient(), athleteId), 'off')
  const time = <label className="rm-time"><span>{t('time')}</span>
    <select disabled={busy} onChange={event => setAt(event.target.value)} value={at}>{REMINDER_TIMES.map(value => <option key={value} value={value}>{t('clock', { time: value })}</option>)}</select>
  </label>
  const result = <p aria-live="polite" className={said === 'failed' || said === 'denied' || said === 'default' ? 'rm-said is-bad' : 'rm-said'} id={said ? 'rm-here' : undefined} role="status" tabIndex={-1}>{said && t(`said.${said}`)}</p>

  // On a training day the start button stands alone: the question is one tap away.
  if (reminder.paused && !offer && !open) return <>
    <p className="rm-line">{t('paused.line')} <button className="rm-quiet" id="rm-here" onClick={() => show(true)} type="button">{t('change')}</button></p>
    {children}
  </>
  if (reminder.paused) return <section aria-labelledby="rm-title" className="rm">
    <h2 id={said ? undefined : 'rm-here'} tabIndex={-1}><span id="rm-title">{t('paused.title')}</span></h2>
    <p>{t(guardian ? 'paused.guardian' : 'paused.body')}</p>
    <div className="rm-two">
      <button className="gl-btn gl-btn-primary" disabled={busy} onClick={() => run(() => phone === 'default' ? turnOn({ key, words }, what(at)) : changeTime(what(at)), 'on')} type="button">{t('paused.go')}</button>
      <button className="gl-btn gl-btn-secondary" disabled={busy} onClick={stop} type="button">{t('paused.stop')}</button>
    </div>
    {result}
  </section>

  if (reminder.at) return <>
    <section aria-label={t('title')} className="rm is-on">
      <p className="rm-on"><Bell size={18} aria-hidden="true" /><span>{t('on', { time: reminder.at })}</span>
        <button aria-expanded={open} className="rm-quiet" onClick={() => { setOpen(shown => !shown); setSaid(null) }} type="button">{t(open ? 'less' : 'change')}</button></p>
      {phone === 'denied' && <p>{t('phoneDenied')}</p>}
      {phone === 'default' && <button className="gl-btn gl-btn-secondary" disabled={busy} onClick={start} type="button">{t('alsoHere')}</button>}
      {open && <div className="rm-more">
        {time}
        <button className="gl-btn gl-btn-primary" disabled={busy || at === reminder.at} onClick={() => run(() => changeTime(what(at)), 'changed')} type="button">{t('save')}</button>
        <button className="rm-quiet is-stop" disabled={busy} onClick={stop} type="button">{t('stop')}</button>
      </div>}
      {result}
    </section>
    {children}
  </>

  // Off. A phone that cannot remind says what it takes; one that has been told no is offered nothing.
  const can = phone === 'default' || phone === 'granted'
  if (offer && phone === 'none') { const why = whyNot(); return <>{why !== 'other' && <p className="rm-line">{t(`cannot.${why}`)}</p>}{children}</> }
  if (!offer || (!can && !said)) return children
  if (closed && !open) return <>
    <p className="rm-line">{said === 'off' && <span role="status">{t('said.off')} </span>}<button className="rm-quiet" id="rm-here" onClick={() => show(true)} type="button"><Bell size={16} aria-hidden="true" />{t('title')}</button></p>
    {children}
  </>
  return <section aria-labelledby="rm-title" className="rm">
    <h2 id={said ? undefined : 'rm-here'} tabIndex={-1}><Bell size={20} aria-hidden="true" /><span id="rm-title">{t(guardian ? 'offer.guardian' : 'offer.title')}</span></h2>
    <p>{t('offer.body')}</p>
    {time}
    <div className="rm-two">
      <button className="gl-btn gl-btn-primary" disabled={busy || !can} onClick={start} type="button">{t(busy ? 'busy' : 'offer.go')}</button>
      <button className="gl-btn gl-btn-secondary" disabled={busy} onClick={() => { close(); show(false) }} type="button">{t('offer.no')}</button>
    </div>
    {result}
  </section>
}
