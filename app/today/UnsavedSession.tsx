'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase'
import { tournamentDateRange } from '@/lib/tournament-dates'
import { gateRefusal } from '@/lib/training/age-gate'
import { saveSession } from '@/lib/training/save-session'
import { deviceStore, dropRun, unsavedRuns, type Unsaved } from '@/lib/training/saved-run'
import { tryClock } from '@/lib/training/try'

// A session finished where there was no signal (owner, 25 Dec 2026): this phone kept it, and it is
// offered here until it is saved, on its own date. `titles` names the programmes being followed, by
// enrolment; a session of any other one stays quiet.
export default function UnsavedSession({ userId, today, titles }: { userId: string; today: string; titles: Record<string, string> }) {
  const t = useTranslations('todayPage.unsaved')
  const training = useTranslations('training')
  const locale = useLocale()
  const router = useRouter()
  const [sessions, setSessions] = useState<Unsaved[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setSessions(unsavedRuns(deviceStore, userId, today)) }, [userId, today])
  const session = sessions.find(item => titles[item.enrollmentId])
  if (!session) return null

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    const saved = await saveSession(createClient(), session, null)
    setSaving(false)
    if (!saved.ok) { const refused = gateRefusal(saved.error); setError(refused ? training(`gate.${refused}`) : training('session.failed')); return }
    dropRun(deviceStore, session)
    setSessions(rest => rest.filter(item => item !== session))
    router.refresh()
  }

  return <div className="td-unsaved">
    <p role="status"><b>{t('title')}</b>{titles[session.enrollmentId]} · {tournamentDateRange(locale, session.date)} · {tryClock(session.seconds)}</p>
    {error && <p className="td-error" role="alert">{error}</p>}
    <button className="td-go is-line" disabled={saving} onClick={save} type="button">{saving ? training('session.saving') : t('save')}</button>
  </div>
}
