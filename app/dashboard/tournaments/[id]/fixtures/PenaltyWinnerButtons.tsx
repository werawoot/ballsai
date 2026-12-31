'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useApiErrorText } from '@/lib/use-api-error-text'

// A drawn knockout match: the organizer names who went through on penalties. The
// database checks the rest (sql/56 set_fixture_winner_safely).
export default function PenaltyWinnerButtons({ tournamentId, fixtureKey, teams }: {
  tournamentId: string
  fixtureKey: string
  teams: { id: string; name: string }[]
}) {
  const t = useTranslations('fixtures')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')

  const choose = async (winnerTeamId: string) => {
    setSaving(winnerTeamId)
    setError('')
    const response = await fetch(`/api/tournaments/${tournamentId}/fixtures/winner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fixtureKey, winnerTeamId }),
    }).catch(() => null)
    if (response?.ok) router.refresh()
    else setError(errorText(await response?.json().catch(() => null), t('loadFailed')))
    setSaving('')
  }

  return (
    <div className="od-winner gp-stack">
      <p className="gp-note">{t('chooseWinner')}</p>
      <div className="gp-actions">
        {teams.map(team => (
          <button key={team.id} type="button" disabled={Boolean(saving)} onClick={() => void choose(team.id)} className={`ui-btn ui-btn-sm ${saving === team.id ? 'ui-btn-primary' : 'ui-btn-ghost'}`}>
            {t('winnerButton', { team: team.name })}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="gp-alert">{error}</p>}
    </div>
  )
}
