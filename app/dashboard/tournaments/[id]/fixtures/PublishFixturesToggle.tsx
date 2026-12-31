'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Eye, EyeOff } from 'lucide-react'
import { useApiErrorText } from '@/lib/use-api-error-text'

// Publishing shows team names, fixtures and results to everyone, so it is the
// organizer's explicit choice and can be undone. sql/57 checks who may.
export default function PublishFixturesToggle({ tournamentId, published }: { tournamentId: string; published: boolean }) {
  const t = useTranslations('fixtures')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const toggle = async () => {
    setSaving(true)
    setError('')
    const response = await fetch(`/api/tournaments/${tournamentId}/fixtures/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ published: !published }),
    }).catch(() => null)
    if (response?.ok) router.refresh()
    else setError(errorText(await response?.json().catch(() => null), t('loadFailed')))
    setSaving(false)
  }

  return (
    <section aria-label={t('publishTitle')} className="gp-card gp-stack">
      <div className="gp-title-row">
        <h2 className="gp-title">{t('publishTitle')}</h2>
        <span role="status" className={`gl-status ${published ? 'is-open' : 'is-muted'}`}>{published ? t('publishedNow') : t('privateNow')}</span>
      </div>
      <p className="gp-muted">{t('publishHelp')}</p>
      <div className="gp-actions">
        <button type="button" className={`ui-btn ${published ? 'ui-btn-ghost' : 'ui-btn-primary'}`} onClick={() => void toggle()} disabled={saving}>
          {published ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}{published ? t('publishOff') : t('publishOn')}
        </button>
        {published && <Link href={`/tournaments/${tournamentId}/fixtures`} className="ui-btn ui-btn-ghost">{t('viewPublic')}</Link>}
      </div>
      {error && <p role="alert" className="gp-alert">{error}</p>}
    </section>
  )
}
