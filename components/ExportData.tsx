'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase'
import { PUBLIC_PROFILE_COLUMNS, fetchMyHeight } from '@/lib/athlete-private'

export default function ExportData({ userId, journal = false }: { userId: string; journal?: boolean }) {
  const t = useTranslations('dataRights')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download() {
    if (busy || !window.confirm(t('warning'))) return
    setBusy(true)
    setFailed(false)
    try {
      const db = createClient()
      const verify = async () => {
        const { data, error } = await db.auth.getUser()
        if (error || data.user?.id !== userId) throw new Error('Account changed')
        return data.user
      }
      const user = await verify()
      const records = journal ? {
        consent: (await db.from('measurement_consent').select('accepted_at,version,adult_confirmed')
          .eq('user_id', userId).single().throwOnError()).data,
        measurements: (await db.from('training_measurements').select('measured_on,weight_kg,waist_cm')
          .eq('user_id', userId).order('measured_on').throwOnError()).data,
      } : {
        id: userId, email: user.email,
        athlete: await Promise.all([
          db.from('athlete_profiles').select(PUBLIC_PROFILE_COLUMNS).eq('user_id', userId).maybeSingle().throwOnError(), fetchMyHeight(db, userId),
        ]).then(([row, height]) => row.data && { ...(row.data as object), height_cm: height }),
      }
      await verify()
      if (document.hidden) return
      const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = journal ? 'doensai-journal.json' : 'doensai-profile.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return <div>
    <button type="button" className="pf-btn pf-btn-ghost" disabled={busy} onClick={download}>
      {t(journal ? 'exportJournal' : 'exportProfile')}
    </button>
    {failed && <p role="alert">{t('error')}</p>}
  </div>
}
