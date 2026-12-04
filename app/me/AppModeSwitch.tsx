'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Dumbbell, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { MINOR_UNDER } from '@/lib/profile-readiness'
import { goFresh } from '@/lib/fresh-navigation'
import { APP_MODE_EVENT, APP_MODES, appModeLanding, appModeProblem, type AppMode } from '@/lib/app-mode'

const ICONS = { training: Dumbbell, compete: Trophy } as const

// Training or compete (owner, 4 Dec 2026; sql/122). Changes only which tabs the app shows and
// where it starts: nothing is published, and the public profile keeps its own rules (birth date,
// and guardian consent for a minor), which stay on /profile/edit.
// `profileMissing`: the athlete has no birth date, or is a minor without recorded guardian consent;
// only then does compete mode point to the profile (AGENTS.md rule 9; the rules themselves are not
// changed here).
export default function AppModeSwitch({ mode, profileMissing }: { mode: AppMode; profileMissing: boolean }) {
  const t = useTranslations('mePage.mode')
  const router = useRouter()
  const [current, setCurrent] = useState<AppMode>(mode)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<'notReady' | 'failed' | null>(null)

  const choose = async (next: AppMode) => {
    if (next === current || busy) return
    setBusy(true)
    setProblem(null)
    const { error } = await createClient().rpc('set_my_app_mode', { p_mode: next }).then(answer => answer, () => ({ error: { message: 'network' } }))
    setBusy(false)
    const refused = appModeProblem(error)
    if (refused) { setProblem(refused); return }
    setCurrent(next)
    window.dispatchEvent(new CustomEvent(APP_MODE_EVENT, { detail: next }))
    goFresh(router, appModeLanding(next), 'push')
  }

  return <section className="pf-card me-mode" aria-labelledby="me-mode-title" aria-busy={busy}>
    <div className="pf-card-head"><h2 id="me-mode-title" className="pf-card-title">{t('title')}</h2></div>
    <div className="me-mode-options" role="group" aria-labelledby="me-mode-title">
      {APP_MODES.map(option => {
        const Icon = ICONS[option]
        // aria-disabled, not disabled, so focus stays on the button while the change is saved.
        return <button key={option} type="button" className={`me-mode-option${current === option ? ' is-on' : ''}`} aria-pressed={current === option} aria-disabled={busy || undefined} onClick={() => void choose(option)}>
          <Icon size={20} aria-hidden="true" />
          <b>{t(option)}</b>
          <small>{t(`${option}Hint`)}</small>
        </button>
      })}
    </div>
    {/* Always mounted, so a screen reader announces what changes inside it. */}
    <p className="pf-note" role="status">{busy ? t('working') : ''}</p>
    {problem && <p className="pf-note me-mode-problem" role="alert">{t(problem)}</p>}
    {current === 'compete' && <p className="pf-note">{t('competeTeam')}</p>}
    {current === 'compete' && profileMissing && <p className="pf-note">{t('competeProfile', { minorUnder: MINOR_UNDER })} <Link href="/profile/edit">{t('competeProfileLink')} →</Link></p>}
  </section>
}
