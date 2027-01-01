'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { goFresh } from '@/lib/fresh-navigation'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { cleanTeamName } from '@/lib/own-team'
import { useApiErrorText } from '@/lib/use-api-error-text'

// A coach's own team (sql/78): a name, then straight to the team page. The id is chosen
// here once, so pressing again after a dropped connection gives the same team. `another`: the coach has
// one already, so the form waits folded (owner, 1 Jan 2027) until opened, or reached by its own link (#create).
export default function CreateTeamForm({ another = false }: { another?: boolean }) {
  const t = useTranslations('ownTeam')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [id] = useState(() => crypto.randomUUID())
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const clean = cleanTeamName(name)
  const fold = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const reached = () => { if (fold.current && window.location.hash === '#create') { fold.current.open = true; fold.current.scrollIntoView() } }
    reached()
    window.addEventListener('hashchange', reached)
    return () => window.removeEventListener('hashchange', reached)
  }, [])

  const create = async () => {
    if (busy || !clean) return
    setBusy(true); setError('')
    const response = await fetch('/api/my-team', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create', data: { id, name: clean } }),
    }).catch(() => null)
    const body = response ? await response.json().catch(() => null) : null
    if (!response?.ok) { setBusy(false); setError(errorText(body, t('createFailed'))); return }
    goFresh(router, `/team-members/${id}`, 'push')
  }

  const form = <>
    <p className="tp-note">{t('createHint')}</p>
    <label className="ui-field"><span>{t('nameLabel')}</span>
      <input value={name} maxLength={80} placeholder={t('namePlaceholder')} onChange={event => { setName(event.target.value); setError('') }} />
    </label>
    <button type="button" className="ui-btn ui-btn-primary" disabled={!clean || busy} onClick={create}><Plus size={18} aria-hidden="true" />{busy ? t('creating') : t('create')}</button>
    {error && <p className="tp-alert" role="alert">{error}</p>}
  </>
  if (another) return <details id="create" ref={fold} className="ui-card tm-more"><summary><h2>{t('createAnother')}</h2></summary><div className="tm-create">{form}</div></details>
  return <div id="create" className="ui-card tm-create"><b className="tm-create-title">{t('createTitle')}</b>{form}</div>
}
