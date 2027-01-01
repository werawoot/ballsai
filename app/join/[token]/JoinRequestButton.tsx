'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useApiErrorText } from '@/lib/use-api-error-text'
import { postTeamJoin, teamGateStep, type TeamGateStep } from '@/lib/team-join'
import { createClient } from '@/lib/supabase'
import { thaiDate } from '@/lib/athlete-private'
import { needsGuardian } from '@/lib/training/age-gate'
import { BirthDateStep, GuardianStep } from '@/app/team-members/TeamGate'

export type JoinGate = { step: TeamGateStep | null; asksName: boolean; guardianAccepted: boolean; guardianRequested: boolean }
type Outcome = 'requested' | 'already_requested' | 'joined' | 'already_member'

// Ask to join (ADR-011). `auto` sends the request once on arrival, for someone who came back
// from signing in or making their athlete profile; a repeat is the same request.
// A profile with no name is asked for one here: the coach decides by name (ADR-011).
// `gate`: what the page already knows is missing (a birth date, or a guardian under 11); it is asked before
// anything is sent. The database asks the same (sql/134), and its answer opens the same step.
export default function JoinRequestButton({ token, auto, welcomePath, userId, email, back, gate }: { token: string; auto: boolean; welcomePath: string; userId: string; email: string; back: string; gate: JoinGate }) {
  const t = useTranslations('joinPage')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [error, setError] = useState<{ text: string; needsProfile: boolean; needsName: boolean } | null>(null)
  const [name, setName] = useState('')
  const [step, setStep] = useState(gate.step)
  const sent = useRef(false)

  const ask = async () => {
    if (busy) return
    // However it is sent, `auto` does not send it once more when a step closes.
    sent.current = true
    setBusy(true); setError(null)
    const result = await postTeamJoin('request', { token })
    setBusy(false)
    const missing = result.ok ? null : teamGateStep(result.body?.code)
    setStep(missing)
    if (missing) return
    if (!result.ok) { setError({ text: errorText(result.body, t('failed')), needsProfile: result.body?.code === 'joinProfileRequired', needsName: result.body?.code === 'joinNameRequired' }); return }
    setOutcome(result.body?.data as Outcome)
  }
  const saveName = async () => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (busy || clean.length < 2) return
    setBusy(true)
    const { error: saveError } = await createClient().from('athlete_profiles').update({ display_name: clean }).eq('user_id', userId)
    setBusy(false)
    if (saveError) { setError({ text: t('nameFailed'), needsProfile: false, needsName: true }); return }
    await ask()
  }
  const saved = (birthDate: string) => {
    if (gate.guardianAccepted || !needsGuardian(birthDate, thaiDate(new Date()))) return ask()
    setStep('guardian')
    // The page reads the gate again, so coming back to it does not ask the birth date twice.
    router.refresh()
  }
  useEffect(() => {
    // Sent after this render, not inside it, so the request starts from a settled page.
    if (auto && !step && !sent.current) void Promise.resolve().then(() => { if (!sent.current) void ask() })
  })

  if (outcome) return <div className="ui-card tj-card" role="status">
    <p className="tp-ok">{t(`outcome.${outcome}`)}</p>
    <Link className="ui-btn ui-btn-ghost ui-btn-sm" href="/team-members">{t('myTeams')}</Link>
  </div>
  if (step === 'birthDate') return <>
    <BirthDateStep userId={userId} asksName={gate.asksName} submit={t('ask')}
      onSaved={saved} />
    <p className="tp-note">{t('askHint')}</p>
  </>
  if (step === 'guardian') return <GuardianStep userId={userId} email={email} requested={gate.guardianRequested} back={back} onAccepted={ask} />
  return <>
    <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={ask}>{busy ? t('sending') : t('ask')}</button>
    <p className="tp-note">{t('askHint')}</p>
    {error && <p className="tp-alert" role="alert">{error.text}</p>}
    {error?.needsProfile && <Link className="ui-btn ui-btn-ghost ui-btn-sm" href={welcomePath}>{t('makeProfile')}</Link>}
    {error?.needsName && <form method="post" className="ui-card tj-card" onSubmit={event => { event.preventDefault(); void saveName() }}>
      <label className="ui-field"><span>{t('nameLabel')}</span>
        <input autoComplete="name" minLength={2} maxLength={60} required value={name} onChange={event => setName(event.target.value)} /></label>
      <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy || name.trim().length < 2}>{t('nameSave')}</button>
    </form>}
  </>
}
