'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { goFresh } from '@/lib/fresh-navigation'
import { MailPlus, Users } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { RegisterSteps } from '@/app/tournaments/[id]/RegisterSteps'
import '@/app/tournaments/tournaments.css'
import { NameFirst } from './NameFirst'
import { useApiErrorText, type ApiErrorBody } from '@/lib/use-api-error-text'
import { teamGateStep, type TeamGateStep } from '@/lib/team-join'
import { BirthDateStep, GuardianStep } from './TeamGate'

type TournamentRelation = { name: string | null; fee?: number | null } | { name: string | null; fee?: number | null }[] | null
type Team = { id: string; name: string; tournament_id: string; status: string; tournaments?: TournamentRelation }
type Member = { id: string; team_id: string; athlete_id: string; status: string; invited_at: string; teams?: { name: string | null } | null }

// myName: the coach's own name as families see it; null when not set yet, undefined when unknown.
// firstTeam: the team to open on; the page picks it, falling back to the first one.
// me: who answers the invitations; asked for a birth date or a guardian when sql/134 says one is missing.
export default function TeamMembersClient({ teams, invites, counts, myName, firstTeam, me }: { teams: Team[]; invites: Member[]; counts: Record<string, { accepted: number; pending: number }> | null; myName?: string | null; firstTeam?: string; me?: { id: string; email: string } }) {
  const tl = useTranslations('labels')
  const tInvite = useTranslations('teamInvite')
  const t = useTranslations('teamRoster')
  const errorText = useApiErrorText()
  const [selectedTeam, setSelectedTeam] = useState(teams.some(team => team.id === firstTeam) ? firstTeam! : teams[0]?.id ?? '')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [inviteMessage, setInviteMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [inviteOk, setInviteOk] = useState(false)
  const [inviteState, setInviteState] = useState(invites)
  const [missing, setMissing] = useState<{ invite: string; step: TeamGateStep } | null>(null)
  const router = useRouter()

  const invite = async () => {
    setBusy(true); setMessage('')
    const response = await fetch(`/api/teams/${selectedTeam}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
    const result = await response.json().catch(() => null) as { error?: string } | null
    // The server's own wording for a refusal is shown as it is sent.
    setInviteOk(response.ok)
    setMessage(response.ok ? t('sent') : (result?.error ?? t('sendFailed')))
    if (response.ok) setEmail('')
    setBusy(false)
  }

  const respond = async (id: string, status: 'accepted' | 'declined') => {
    setInviteMessage('')
    const response = await fetch(`/api/team-members/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    // The step stays open until the answer is here, so nothing can be pressed twice.
    if (response.ok) {
      setMissing(null)
      setInviteState(items => items.map(item => item.id === id ? { ...item, status } : item))
      setInviteMessage(status === 'accepted' ? 'รับคำเชิญแล้ว คุณจะถูกเลือกลงผลแข่งให้ทีมนี้ได้เมื่อทีมได้รับการยืนยัน' : 'ปฏิเสธคำเชิญแล้ว')
      return
    }
    const result = await response.json().catch(() => null) as { code?: string; error?: string } | null
    const step = teamGateStep(result?.code)
    setMissing(step && { invite: id, step })
    if (step) return
    setInviteMessage(result?.error ?? 'อัปเดตคำเชิญไม่สำเร็จ')
  }

  const submitTeam = async () => {
    const team = teams.find(item => item.id === selectedTeam)
    if (!team) return
    setBusy(true); setMessage('')
    const response = await fetch(`/api/teams/${team.id}/submit`, { method: 'POST' })
    const result = await response.json().catch(() => null) as ApiErrorBody
    if (!response.ok) {
      setInviteOk(false)
      setMessage(errorText(result, t('submitFailed')))
      setBusy(false)
      return
    }
    goFresh(router, `/tournaments/${team.tournament_id}?teamId=${encodeURIComponent(team.id)}`, 'push')
  }

  const selected = teams.find(team => team.id === selectedTeam)
  const selectedTournament = selected?.tournaments
  const selectedTournamentRow = Array.isArray(selectedTournament) ? selectedTournament[0] : selectedTournament
  const selectedTournamentName = selectedTournamentRow?.name
  // Same rule as tournamentFee(): no fee above zero means a free entry with no slip step.
  const selectedFree = !(Number(selectedTournamentRow?.fee) > 0)
  // A coach's own team (sql/78): asked to by link first, never submitted to an organizer.
  const own = Boolean(selected) && !selected?.tournament_id
  const registering = selected?.status === 'draft' && Boolean(selected?.tournament_id)

  return <div style={{ display: 'grid', gap: 16 }}>
    {teams.length > 0 && <section aria-label={t('invite')} style={{ display: 'grid', gap: 12 }}>
      {/* A coach's own team (sql/78, no tournament) is never submitted: no registration steps. */}
      {registering && <RegisterSteps current={2} free={selectedFree} />}
      <p className="ui-eyebrow" style={{ letterSpacing: 0, textTransform: 'none', fontSize: 13, margin: 0 }}>{selected?.name}{selectedTournamentName ? ` · ${selectedTournamentName}` : ''}</p>
      {/* An own team's form sits in a fold that is its heading. */}
      {!own && <h2 className="ui-h1" style={{ margin: 0 }}>{(counts?.[selectedTeam]?.accepted ?? 0) + (counts?.[selectedTeam]?.pending ?? 0) === 0 ? t('inviteFirst') : t('invite')}</h2>}
      {teams.length > 1 && <select aria-label={t('team')} value={selectedTeam} onChange={e => setSelectedTeam(e.target.value)} style={{ width: '100%', padding: 11, borderRadius: 10, border: '1px solid var(--ui-line)' }}>
        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>}
      {myName === null && <NameFirst />}
      <label className="ui-field">
        <span>{t('emailLabel')}</span>
        <input autoComplete="off" inputMode="email" onChange={e => setEmail(e.target.value)} placeholder="name@example.com" type="email" value={email} />
      </label>
      <button className="ui-btn ui-btn-ghost" disabled={busy || !email || !selectedTeam} onClick={invite} type="button"><MailPlus size={18} aria-hidden="true" />{busy ? t('sending') : t('send')}</button>
      {message && <p role={inviteOk ? 'status' : 'alert'} style={{ margin: 0, color: inviteOk ? '#15803d' : '#b91c1c', fontSize: 14 }}>{message}</p>}
      <p style={{ margin: 0, color: 'var(--ui-mute)', fontSize: 13, lineHeight: 1.55 }}>{t(own ? 'hintClub' : 'hint')}</p>
      {counts && selected && <p style={{ margin: 0, color: 'var(--ui-mute)', fontSize: 13, fontWeight: 700 }}>{t('counts', { accepted: counts[selected.id]?.accepted ?? 0, pending: counts[selected.id]?.pending ?? 0 })}</p>}
      {registering && <div className="tn-dock"><div className="tn-dock-inner">
        {counts && (counts[selected.id]?.accepted ?? 0) < 1 && <p style={{ margin: '0 0 8px', textAlign: 'center', color: 'var(--ui-mute)', fontSize: 13 }}>{t('needAccepted', { count: counts[selected.id]?.accepted ?? 0 })}</p>}
        <button className="ui-btn ui-btn-primary" disabled={busy || Boolean(counts && (counts[selected.id]?.accepted ?? 0) < 1)} onClick={submitTeam} type="button">{busy ? t('submitting') : t(selectedFree ? 'submitFree' : 'submit')}</button>
      </div></div>}
    </section>}

    {inviteState.length > 0 && <section style={{ background: 'var(--ui-card)', borderRadius: 16, padding: 18, border: '1px solid var(--ui-line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, marginBottom: 12 }}><Users size={18} color="#0F7A3F" aria-hidden="true" /> คำเชิญของฉัน</div>
      <div style={{ display: 'grid', gap: 10 }}>
        {inviteState.map(invite => <div key={invite.id} style={{ display: 'grid', gap: 10, border: '1px solid var(--ui-line)', borderRadius: 12, padding: 14 }}>
          <div><strong>{invite.teams?.name ?? 'ทีมของคุณ'}</strong><div style={{ color: 'var(--ui-mute)', fontSize: 12 }}>{invite.status === 'pending' ? 'รอการตอบรับ' : invite.status === 'accepted' ? 'เข้าร่วมแล้ว' : 'ปฏิเสธแล้ว'}</div></div>
          {me && missing?.invite === invite.id && (missing.step === 'birthDate'
            ? <BirthDateStep userId={me.id} submit={tInvite('saveAndJoin')} onSaved={() => respond(invite.id, 'accepted')} />
            : <GuardianStep userId={me.id} email={me.email} back="/team-members" onAccepted={() => respond(invite.id, 'accepted')} />)}
          {invite.status === 'pending' && <div style={{ display: 'grid', gap: 8, width: '100%' }}>
            {/* Once a step is open, that is the one thing to do; what joining means was read before pressing. */}
            {missing?.invite !== invite.id && <>
              <p style={{ margin: 0, color: 'var(--ui-mute)', fontSize: 13, lineHeight: 1.6 }}>{tInvite('ifJoin')}<br />{tInvite('ifDecline')}</p>
              <button type="button" className="ui-btn ui-btn-primary" onClick={() => respond(invite.id, 'accepted')}>{tInvite('join')}</button>
            </>}
            <button type="button" className="ui-btn ui-btn-ghost" onClick={() => respond(invite.id, 'declined')}>{tInvite('decline')}</button>
          </div>}
        </div>)}
      </div>
      {inviteMessage && <div style={{ marginTop: 12, background: inviteMessage.includes('ไม่สำเร็จ') ? 'var(--ui-sunk)' : 'var(--ui-card)', color: inviteMessage.includes('ไม่สำเร็จ') ? '#b91c1c' : '#166534', borderRadius: 10, padding: '10px 12px', fontSize: 13, lineHeight: 1.5 }}>{inviteMessage}{inviteMessage.startsWith('รับคำเชิญแล้ว') && <Link href="/career" style={{ display: 'block', marginTop: 5, color: 'inherit', fontWeight: 800 }}>{tl('teamMembersLabels.passport')}</Link>}</div>}
    </section>}
  </div>
}
