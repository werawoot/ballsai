'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import ConfirmButton from '@/components/ConfirmButton'
import { useApiErrorText } from '@/lib/use-api-error-text'
import type { TournamentTeam } from '@/lib/tournament-teams'

const NAME_MAX = 80

function useAddedTeams(tournamentId: string) {
  const t = useTranslations('addedTeams')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async (method: 'POST' | 'DELETE', body: { id: string; name?: string }) => {
    setBusy(true)
    setError('')
    const response = await fetch(`/api/tournaments/${tournamentId}/added-teams`, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null)
    if (response?.ok) router.refresh()
    else setError(errorText(await response?.json().catch(() => null), t('failed')))
    setBusy(false)
    return Boolean(response?.ok)
  }
  return { t, busy, error, send }
}

// One name after the other: Enter adds the team and the field is empty and ready for the next.
export function AddTeamForm({ tournamentId }: { tournamentId: string }) {
  const { t, busy, error, send } = useAddedTeams(tournamentId)
  const [name, setName] = useState('')
  const [added, setAdded] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // The team's id is chosen here and kept until it is added, so a request sent again is the same team.
  const id = useRef('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setAdded('')
    id.current ||= crypto.randomUUID()
    if (await send('POST', { id: id.current, name })) {
      id.current = ''
      setAdded(name.trim())
      setName('')
    }
    field.current?.focus()
  }

  return <form method="post" onSubmit={submit} className="gp-stack">
    <div>
      <label htmlFor="added-team-name" className="gp-label">{t('name')}</label>
      <input ref={field} id="added-team-name" className="gp-input" value={name} onChange={event => setName(event.target.value)} maxLength={NAME_MAX} required minLength={2}
        placeholder={t('placeholder')} autoComplete="off" enterKeyHint="done" aria-describedby="added-team-hint" />
    </div>
    <p id="added-team-hint" className="gp-muted">{t('hint')}</p>
    <button type="submit" className="ui-btn ui-btn-primary" disabled={busy}><Plus size={18} aria-hidden="true" /> {busy ? t('adding') : t('add')}</button>
    <p role="status" className={added ? 'gp-ok' : undefined} hidden={!added}>{added && t('added', { name: added })}</p>
    {error && <p role="alert" className="gp-alert">{error}</p>}
  </form>
}

// A team the organizer added: its name can be corrected, and it can be taken out until it plays.
export function AddedTeamRow({ tournamentId, team }: { tournamentId: string; team: TournamentTeam }) {
  const { t, busy, error, send } = useAddedTeams(tournamentId)
  const [name, setName] = useState<string | null>(null)

  const rename = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || name === null) return
    if (name.trim() === team.name || await send('POST', { id: team.id, name })) setName(null)
  }

  return <li className="od-team">
    {name === null ? <>
      <div className="od-top"><b>{team.name}</b><span className="gl-status is-muted">{t('addedBadge')}</span></div>
      <div className="od-team-actions">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={busy} aria-label={`${t('rename')}: ${team.name}`} onClick={() => setName(team.name)}><Pencil size={16} aria-hidden="true" /> {t('rename')}</button>
        <ConfirmButton label={t('remove')} icon={<Trash2 size={16} aria-hidden="true" />} question={t('removeAsk', { name: team.name })} disabled={busy} onConfirm={() => { void send('DELETE', { id: team.id }) }} />
      </div>
    </> : <form method="post" onSubmit={rename} className="gp-stack">
      <input className="gp-input" value={name} onChange={event => setName(event.target.value)} maxLength={NAME_MAX} required minLength={2} autoFocus autoComplete="off" enterKeyHint="done" aria-label={`${t('name')}: ${team.name}`} />
      <div className="od-team-actions">
        <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy}>{busy ? t('saving') : t('save')}</button>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={busy} onClick={() => setName(null)}>{t('cancel')}</button>
      </div>
    </form>}
    {error && <p role="alert" className="gp-alert">{error}</p>}
  </li>
}
