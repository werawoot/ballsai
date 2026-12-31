'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import ConfirmButton from '@/components/ConfirmButton'
import { cleanTeamName } from '@/lib/own-team'
import { useApiErrorText } from '@/lib/use-api-error-text'
import type { TournamentTeam } from '@/lib/tournament-teams'

const NAME_MAX = 80

function useTeamRequest(tournamentId: string) {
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
  return { t, busy, error, send, clearError: () => setError('') }
}

// One name after the other: Enter adds the team and the field is empty and ready for the next.
export function AddTeamForm({ tournamentId }: { tournamentId: string }) {
  const { t, busy, error, send } = useTeamRequest(tournamentId)
  const [name, setName] = useState('')
  const [added, setAdded] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // The team's id is chosen here and kept with its name until it is added: the same name sent again is the same team,
  // another name is another team, also when the answer to the first was lost on the way.
  const pending = useRef({ id: '', name: '' })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setAdded('')
    const wanted = cleanTeamName(name) ?? name
    if (pending.current.name !== wanted) pending.current = { id: crypto.randomUUID(), name: wanted }
    if (await send('POST', pending.current)) {
      pending.current = { id: '', name: '' }
      setAdded(wanted)
      // What was typed meanwhile is the next team.
      setName(now => now === name ? '' : now)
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
    <div role="status">{added && <p className="gp-ok">{t('added', { name: added })}</p>}</div>
    {error && <p role="alert" className="gp-alert">{error}</p>}
  </form>
}

// A team the organizer added: its name can be corrected, and it can be taken out until it plays.
export function AddedTeamRow({ tournamentId, team }: { tournamentId: string; team: TournamentTeam }) {
  const { t, busy, error, send, clearError } = useTeamRequest(tournamentId)
  const [name, setName] = useState<string | null>(null)

  const rename = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || name === null) return
    if (name.trim() === team.name) close()
    else if (await send('POST', { id: team.id, name })) setName(null)
  }
  const close = () => { clearError(); setName(null) }

  return <li className="od-team">
    {name === null ? <>
      <div className="od-top"><b>{team.name}</b><span className="gl-status is-muted">{t('addedBadge')}</span></div>
      <div className="od-team-actions">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={busy} aria-label={`${t('rename')}: ${team.name}`} onClick={() => setName(team.name)}><Pencil size={16} aria-hidden="true" /> {t('rename')}</button>
        <ConfirmButton label={<>{t('remove')}<span className="sr-only">: {team.name}</span></>} icon={<Trash2 size={16} aria-hidden="true" />} question={t('removeAsk', { name: team.name })} disabled={busy} onConfirm={() => { void send('DELETE', { id: team.id }) }} />
      </div>
    </> : <form method="post" onSubmit={rename} className="gp-stack">
      <input className="gp-input" value={name} onChange={event => setName(event.target.value)} maxLength={NAME_MAX} required minLength={2} autoFocus autoComplete="off" enterKeyHint="done" aria-label={`${t('name')}: ${team.name}`} />
      <div className="od-team-actions">
        <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy}>{busy ? t('saving') : t('save')}</button>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={busy} onClick={close}>{t('cancel')}</button>
      </div>
    </form>}
    {error && <p role="alert" className="gp-alert">{error}</p>}
  </li>
}
