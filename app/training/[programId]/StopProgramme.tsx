'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase'
import { saveSession } from '@/lib/training/save-session'
import { deviceStore, dropRun, underWay, unsavedRuns, type Unsaved } from '@/lib/training/saved-run'

// What the database refuses however often it is asked (sql/63, sql/127): a day or an enrolment it no longer takes,
// or an under-11 whose guardian link has ended. Any other error may pass the next time.
const REFUSED = ['P0001', '23514', '42501']

// Where the athlete stands on this programme, and the way out of it (owner, 26 Dec 2026; T75). Asked once
// more, then the enrolment is marked stopped (sql/63): nothing recorded is deleted, and the days in a row stay
// (lib/athlete-home.ts). What only this phone holds is saved first, or the person hears that it goes. A second
// press, or another tab, finds it stopped already and changes nothing.
export default function StopProgramme({ enrollmentId, userId, today, children }: { enrollmentId: string | null; userId: string; today: string; children: ReactNode }) {
  const t = useTranslations('training.stop')
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [unsaved, setUnsaved] = useState<Unsaved[]>([])
  const [halfDone, setHalfDone] = useState(false)
  // The person has read that a session cannot be saved: the next press stops all the same.
  const [refused, setRefused] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [failed, setFailed] = useState(false)
  // The one just stopped: the page, read again, has no programme running, and this stays to say so.
  const [stopped, setStopped] = useState<string | null>(null)
  const done = stopped !== null && (enrollmentId === null || enrollmentId === stopped)

  // Focus goes where the words went: to the question, back to its button, or to the result.
  const here = useRef<HTMLElement | null>(null)
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current) here.current?.focus()
    shown.current = true
  }, [asking, done])
  // What the question adds opens behind the button fixed to the bottom of the page: bring its answers up. In
  // braces, because newer browsers return a promise here, which React would call as the effect's clean-up.
  const question = useRef<HTMLDivElement | null>(null)
  useEffect(() => { question.current?.scrollIntoView({ block: 'nearest' }) }, [asking, refused, failed])

  const ask = () => {
    setUnsaved(unsavedRuns(deviceStore, userId, today).filter(session => session.enrollmentId === enrollmentId))
    setHalfDone(enrollmentId !== null && underWay(deviceStore, { userId, enrollmentId, date: today }))
    setRefused(false)
    setAsking(true)
  }
  const keep = () => { setFailed(false); setAsking(false) }
  const stop = async () => {
    if (stopping) return
    setStopping(true)
    setFailed(false)
    const fail = () => { setStopping(false); setFailed(true) }
    const db = createClient()
    // A session finished with no signal goes in first: the database takes none for a stopped programme. If that
    // fails nothing is stopped, and one it will never take is told first.
    let lost = false
    for (const session of unsaved) {
      const saved = await saveSession(db, session, null)
      if (saved.ok) dropRun(deviceStore, session)
      else if (REFUSED.includes(saved.error.code ?? '')) lost = true
      else return fail()
    }
    if (lost && !refused) { setStopping(false); setRefused(true); return }
    await db.from('training_enrollments').update({ status: 'stopped' }).eq('athlete_id', userId).eq('id', enrollmentId).eq('status', 'active')
    // Read back, because an update that finds no row is no error: another tab may have signed someone else in.
    const { data: row } = await db.from('training_enrollments').select('status').eq('athlete_id', userId).eq('id', enrollmentId).maybeSingle()
    if (!row || row.status === 'active') return fail()
    setStopping(false)
    setAsking(false)
    setStopped(enrollmentId)
    router.refresh()
  }

  if (done) return <section className="ui-card tr-mine">
    <p ref={node => { here.current = node }} role="status" tabIndex={-1}><b>{t('done')}</b></p>
    <Link className="ui-btn ui-btn-ghost ui-btn-sm" href="/training?tab=programs">{t('other')}</Link>
  </section>
  if (!enrollmentId) return null
  return <section aria-labelledby="tr-mine" className="ui-card tr-mine">
    {children}
    {asking
      ? <div className="tr-stop" ref={question} role="group" aria-labelledby="tr-stop-ask">
          <p id="tr-stop-ask" ref={node => { here.current = node }} tabIndex={-1}><b>{t('ask')}</b></p>
          <p>{t('body')}</p>
          {halfDone && <p>{t('halfDone')}</p>}
          {refused ? <p className="tr-error" role="alert">{t('refused')}</p> : unsaved.length > 0 && <p>{t('unsaved')}</p>}
          {failed && <p className="tr-error" role="alert">{t('failed')}</p>}
          <button className="ui-btn ui-btn-ghost ui-btn-sm is-stop" disabled={stopping} onClick={stop} type="button">{t(stopping ? 'stopping' : 'confirm')}</button>
          <button className="ui-btn ui-btn-ghost ui-btn-sm" disabled={stopping} onClick={keep} type="button">{t('keep')}</button>
        </div>
      : <button className="tr-quiet" onClick={ask} ref={node => { here.current = node }} type="button">{t('open')}</button>}
  </section>
}
