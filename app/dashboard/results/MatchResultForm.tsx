'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { ChevronDown, Eye, Save } from 'lucide-react'
import { apiErrorText } from '@/lib/api-error-text'
import {
  addAssist, addGoal, addToScore, emptyEntry, entryOf, namedGoals, performances,
  teamScore, toggleCleanSheet, toggleMvp, togglePlayed, type EntryState, type Side,
} from '@/lib/match-entry'
import './results.css'

type TournamentOption = { id: string; name: string; organizer_id: string }
type TeamOption = { id: string; name: string; tournament_id: string; status: string }
type PlayerOption = {
  id: string
  player_id: string | null
  player_name: string
  position: string
  pts: number
  teamId: string
  isNew?: boolean
}
type PreviewItem = {
  playerRankId: string
  playerName: string
  teamId: string
  ratingBefore: number
  ratingAfter: number
  ratingChange: number
  matchChange: number
  performanceBonus: number
  confidence: string
}
// The same two teams' result of the last 3 hours, the score turned the way this match is entered.
type Repeat = { id: string; at: string; scoreA: number; scoreB: number }
type Answer = { error?: string; code?: string; preview?: PreviewItem[]; repeat?: Repeat | null } | null
type Step = 'entry' | 'preview' | 'done'

// Few enough players that a search box would only be in the way.
const SEARCH_FROM = 12

// Recording a match is a handful of taps: choose the two teams, set the score with − and +,
// check, confirm. Naming who played and who scored is folded below and optional (ADR-018); a
// named goal is part of the score, so the two cannot disagree.
export default function MatchResultForm({ tournaments, teams, players, initialTeams }: {
  tournaments: TournamentOption[]
  teams: TeamOption[]
  players: PlayerOption[]
  // Two teams chosen by a link from the fixture board (lib/fixture-record.ts); blank otherwise.
  initialTeams?: { teamAId: string; teamBId: string }
}) {
  const t = useTranslations('matchEntry')
  const tApi = useTranslations('apiErrors')
  const locale = useLocale()
  const router = useRouter()
  const tournamentId = tournaments[0]?.id ?? ''
  const tournamentTeams = useMemo(() => teams.filter(team => team.tournament_id === tournamentId), [teams, tournamentId])
  // With exactly two teams, or two chosen by the link, there is nothing to choose.
  const initial = () => initialTeams?.teamAId && initialTeams.teamBId
    ? emptyEntry(initialTeams.teamAId, initialTeams.teamBId)
    : tournamentTeams.length === 2 ? emptyEntry(tournamentTeams[0].id, tournamentTeams[1].id) : emptyEntry()

  const [entry, setEntry] = useState<EntryState>(initial)
  const [step, setStep] = useState<Step>('entry')
  const [tab, setTab] = useState<Side>('A')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState('')
  const [preview, setPreview] = useState<PreviewItem[]>([])
  const [repeat, setRepeat] = useState<Repeat | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // One id per preview: every confirm of that preview, retried or double-tapped, is the
  // same submission and records the match once (sql/60). A new preview gets a new id.
  const [requestId, setRequestId] = useState('')

  const teamsPage = `/dashboard/tournaments/${tournamentId}/teams`
  const teamName = (id: string) => tournamentTeams.find(team => team.id === id)?.name ?? ''
  const scoreA = teamScore(entry, players, 'A')
  const scoreB = teamScore(entry, players, 'B')
  const named = performances(entry, players)
  const bothChosen = Boolean(entry.teamAId && entry.teamBId)

  const change = (next: EntryState) => { setEntry(next); setError('') }
  const chooseTeam = (id: string) => {
    if (!entry.teamAId) change({ ...entry, teamAId: id })
    else if (id === entry.teamAId) change({ ...entry, teamAId: '' })
    else change({ ...entry, teamBId: id })
  }

  const messageOf = (result: Answer) => apiErrorText(result, code => (tApi.has(code as never) ? tApi(code as never) : null), t('failed'))
  const post = async (mode: 'preview' | 'confirm') => {
    const response = await fetch('/api/match-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        requestId: mode === 'confirm' ? requestId : undefined,
        seenResultId: mode === 'confirm' ? repeat?.id : undefined,
        tournamentId,
        teamAId: entry.teamAId,
        teamBId: entry.teamBId,
        teamAScore: scoreA,
        teamBScore: scoreB,
        performances: named,
      }),
    })
    return { ok: response.ok, result: await response.json().catch(() => null) as Answer }
  }
  const showCheck = (result: Answer, earlier: Repeat | null = null) => {
    const found = result?.repeat ?? earlier
    setPreview(result?.preview ?? [])
    setRepeat(found)
    // The list below should hold the result being asked about, whoever recorded it.
    if (found) router.refresh()
  }

  const send = async (mode: 'preview' | 'confirm') => {
    setLoading(true)
    setError('')
    try {
      const { ok, result } = await post(mode)
      if (ok && mode === 'preview') {
        showCheck(result)
        setRequestId(crypto.randomUUID())
        setStep('preview')
      } else if (ok) {
        setStep('done')
        router.refresh()
      } else if (result?.code === 'repeatMatch' && result.repeat) {
        // Someone recorded these teams in between. Ask, with the figures worked out again, because that
        // result may have moved the same athletes. Nothing was recorded, so the submission keeps its id.
        const again = await post('preview')
        if (again.ok) showCheck(again.result, result.repeat)
        else setError(messageOf(again.result))
      } else setError(messageOf(result))
    } catch {
      setError(t('network'))
    } finally {
      setLoading(false)
    }
  }

  const toEntry = () => { setStep('entry'); setPreview([]); setRequestId(''); setRepeat(null); setError('') }
  const reset = () => { setEntry(initial()); setTab('A'); setQuery(''); setOpenId(''); toEntry() }

  const hasAthletes = players.some(player => player.teamId === entry.teamAId || player.teamId === entry.teamBId)
  const goalsNamed = { A: namedGoals(entry, players, 'A'), B: namedGoals(entry, players, 'B') }
  const sideTeamId = tab === 'A' ? entry.teamAId : entry.teamBId
  const roster = players.filter(player => player.teamId === sideTeamId)
  const needle = query.trim().toLowerCase()
  const shown = needle ? roster.filter(player => `${player.player_name} ${player.position}`.toLowerCase().includes(needle)) : roster

  const stepper = (label: string, aria: string, value: number, onLess: () => void, onMore: () => void) => (
    <div className="mr-stepper">
      <span>{label}</span>
      <button type="button" className="mr-chip" aria-label={`${aria}: ${t('less')}`} onClick={onLess}>−</button>
      <b>{value}</b>
      <button type="button" className="mr-chip" aria-label={`${aria}: ${t('moreCount')}`} onClick={onMore}>+</button>
    </div>
  )

  const scoreSide = (side: Side) => {
    const team = teamName(side === 'A' ? entry.teamAId : entry.teamBId)
    const score = side === 'A' ? scoreA : scoreB
    return <div>
      <div aria-live="polite" aria-atomic="true">
        <div className="mr-score">{score}</div>
        <div className="mr-board-name">{team}</div>
      </div>
      <div className="mr-board-keys">
        <button type="button" className="mr-key" aria-label={t('scoreLess', { team })} disabled={score <= goalsNamed[side]} onClick={() => change(addToScore(entry, players, side, -1))}>−</button>
        <button type="button" className="mr-key is-more" aria-label={t('scoreMore', { team })} onClick={() => change(addToScore(entry, players, side, 1))}>+</button>
      </div>
    </div>
  }

  if (step === 'done') {
    return <div className="mr-body gp-card">
      <p className="mr-done" role="status">{t('done')} · {teamName(entry.teamAId)} {scoreA} – {scoreB} {teamName(entry.teamBId)}</p>
      <div className="mr-dock"><div className="mr-dock-in"><button type="button" className="ui-btn ui-btn-primary" onClick={reset}>{t('next')}</button></div></div>
    </div>
  }

  if (step === 'preview') {
    return <div className="mr-body gp-card">
      <p className="mr-eyebrow">{t('previewEyebrow')}</p>
      <h2 className="mr-title">{teamName(entry.teamAId)} {scoreA} – {scoreB} {teamName(entry.teamBId)}</h2>
      {repeat && <p className="mr-repeat" role="alert">{t('repeatText', {
        time: new Date(repeat.at).toLocaleTimeString(locale === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }),
        a: repeat.scoreA, b: repeat.scoreB,
      })}{(repeat.scoreA !== scoreA || repeat.scoreB !== scoreB) && ` ${t('repeatDiffers')}`}</p>}
      {named.length === 0
        ? <div className="mr-only"><strong>{t('scoreOnlyTitle')}</strong><p className="mr-sub">{t('scoreOnlyText')}</p></div>
        : <p className="mr-sub">{t('previewSub')}</p>}
      <div style={{ marginTop: 14 }}>
        {preview.map(item => <div className="mr-result" key={item.playerRankId}>
          <div>
            <strong>{item.playerName}</strong>
            <small>{t('ratingLine', { match: `${item.matchChange >= 0 ? '+' : ''}${item.matchChange}`, bonus: item.performanceBonus })}</small>
          </div>
          <div className={`mr-delta ${item.ratingChange >= 0 ? 'is-up' : 'is-down'}`}>
            {item.ratingChange >= 0 ? '+' : ''}{item.ratingChange}
            <small>{item.ratingBefore} → {item.ratingAfter}</small>
          </div>
        </div>)}
      </div>
      {repeat && <button type="button" className="mr-link" disabled={loading} onClick={toEntry}>{t('back')}</button>}
      {error && <p className="mr-error" role="alert">{error}</p>}
      <div className="mr-dock"><div className="mr-dock-in">
        {repeat ? <>
          <button type="button" className="ui-btn ui-btn-primary" disabled={loading} onClick={reset}>{t('repeatSame')}</button>
          <button type="button" className="mr-ghost" disabled={loading || !requestId} onClick={() => send('confirm')}>{loading ? t('confirming') : t('repeatNew')}</button>
        </> : <>
          <p className="mr-dock-note">{t('once')}</p>
          <button type="button" className="ui-btn ui-btn-primary" disabled={loading || !requestId} onClick={() => send('confirm')}><Save size={18} aria-hidden="true" /> {loading ? t('confirming') : t('confirm')}</button>
          <button type="button" className="mr-ghost" disabled={loading} onClick={toEntry}>{t('back')}</button>
        </>}
      </div></div>
    </div>
  }

  // Step 1a: which two teams.
  if (!bothChosen || entry.teamAId === entry.teamBId) {
    return <div className="mr-body gp-card">
      <p className="mr-eyebrow">{t('eyebrow')}</p>
      <h2 className="mr-title">{t('teamsTitle')}</h2>
      <p className="mr-sub">{t('teamsHint')}</p>
      {tournamentTeams.length > 0 && <ul className="mr-teams">{tournamentTeams.map(team => {
          const role = team.id === entry.teamAId ? t('home') : team.id === entry.teamBId ? t('away') : ''
          return <li key={team.id}><button type="button" className="mr-team" aria-pressed={Boolean(role)} onClick={() => chooseTeam(team.id)}>
            <span>{team.name}</span>{role && <span className="gl-status is-open">{role}</span>}
          </button></li>
        })}</ul>}
      {/* A team may be missing because its coach never signed up: the organizer adds it by name (ADR-018 part 2). */}
      {tournamentTeams.length < 2
        ? <div className="mr-empty"><p style={{ margin: '0 0 12px' }}>{t('noTeams')}</p><Link href={teamsPage} className="ui-btn ui-btn-primary">{t('addTeams')}</Link></div>
        : <Link href={teamsPage} className="mr-link">{t('addTeams')}</Link>}
    </div>
  }

  // Step 1b: the score, and who played if the organizer wants to say.
  return <div className="mr-body gp-card">
    <p className="mr-eyebrow">{t('eyebrow')}</p>
    <div className="mr-board">
      {scoreSide('A')}
      <span className="mr-board-dash" aria-hidden="true">–</span>
      {scoreSide('B')}
    </div>
    <p className="mr-sub" style={{ textAlign: 'center', fontSize: 13 }}>{t('scoreHint')}</p>
    <button type="button" className="mr-link" onClick={() => change(emptyEntry())}>{t('changeTeams')}</button>

    {!hasAthletes && <p className="mr-empty">{t('namesNone')}</p>}
    {hasAthletes && <details className="mr-names">
      <summary><span><b>{t('namesTitle')}</b><small>{t('namesSub')}</small></span><ChevronDown size={20} aria-hidden="true" /></summary>
      <p className="mr-sub">{t('namesHint')}</p>
      <div className="mr-tabs" role="group">
        {(['A', 'B'] as const).map(side => <button key={side} type="button" className="mr-tab" aria-pressed={tab === side} onClick={() => { setTab(side); setQuery(''); setOpenId('') }}>
          {teamName(side === 'A' ? entry.teamAId : entry.teamBId)}
        </button>)}
      </div>

      {roster.length > SEARCH_FROM && <input className="mr-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('searchPlaceholder')} aria-label={t('searchPlaceholder')} />}
      {roster.length === 0 && <p className="mr-empty">{t('noPlayers')}</p>}

      {shown.map(player => {
        const state = entryOf(entry, player.id)
      const about = [player.position, player.isNew ? t('newPlayer') : ''].filter(Boolean).join(' · ')
        return <div className="mr-player" key={player.id}>
          <div className="mr-line">
            <button type="button" className="mr-name" aria-pressed={state.played} aria-label={`${t('played', { name: player.player_name })} ${about}`} onClick={() => change(togglePlayed(entry, player.id))}>
              <span>{player.player_name}</span>
              <small>{about}</small>
            </button>
            <button type="button" className="mr-chip" aria-pressed={state.goals > 0} aria-label={t('goal', { name: player.player_name }) + (state.goals > 0 ? ` (${state.goals})` : '')} onClick={() => change(addGoal(entry, player.id, 1))}>⚽{state.goals > 0 && ` ${state.goals}`}</button>
            <button type="button" className="mr-chip is-mvp" aria-pressed={state.mvp} aria-label={t('mvp', { name: player.player_name })} onClick={() => change(toggleMvp(entry, player.id))}>★</button>
            <button type="button" className="mr-chip is-quiet" aria-expanded={openId === player.id} aria-label={t('more', { name: player.player_name })} onClick={() => setOpenId(openId === player.id ? '' : player.id)}>⋯</button>
          </div>
          {openId === player.id && <div className="mr-details">
            {stepper('⚽', t('goalWord'), state.goals, () => change(addGoal(entry, player.id, -1)), () => change(addGoal(entry, player.id, 1)))}
            {stepper(t('assists'), t('assists'), state.assists, () => change(addAssist(entry, player.id, -1)), () => change(addAssist(entry, player.id, 1)))}
            <button type="button" className="mr-chip" aria-pressed={state.cleanSheet} onClick={() => change(toggleCleanSheet(entry, player.id))}>{t('cleanSheet')}</button>
          </div>}
        </div>
      })}
      <p className="mr-named" aria-live="polite">{t('namedGoals', { named: goalsNamed[tab], total: tab === 'A' ? scoreA : scoreB })}</p>
    </details>}

    {error && <p className="mr-error" role="alert">{error}</p>}
    <div className="mr-dock"><div className="mr-dock-in">
      <button type="button" className="ui-btn ui-btn-primary" disabled={loading} onClick={() => send('preview')}><Eye size={18} aria-hidden="true" /> {loading ? t('previewing') : t('preview')}</button>
    </div></div>
  </div>
}
