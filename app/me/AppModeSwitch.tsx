'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Dumbbell, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { goFresh } from '@/lib/fresh-navigation'
import { APP_MODE_EVENT, APP_MODES, appModeLanding, appModeProblem, type AppMode } from '@/lib/app-mode'

const ICONS = { training: Dumbbell, compete: Trophy } as const

// Training or compete (owner, 4 Dec 2026; sql/122). Changes only which tabs the app shows and
// where it starts: nothing is published, and the public profile keeps its own rules (birth date,
// and guardian consent for a minor), which stay on /profile/edit.
export default function AppModeSwitch({ mode }: { mode: AppMode }) {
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
        return <button key={option} type="button" className={`me-mode-option${current === option ? ' is-on' : ''}`} aria-pressed={current === option} disabled={busy} onClick={() => void choose(option)}>
          <Icon size={20} aria-hidden="true" />
          <b>{t(option)}</b>
          <small>{t(`${option}Hint`)}</small>
        </button>
      })}
    </div>
    {busy && <p className="pf-note" role="status">{t('working')}</p>}
    {problem && <p className="pf-note me-mode-problem" role="alert">{t(problem)}</p>}
    {current === 'compete' && <p className="pf-note">{t('competeNeeds')} <Link href="/profile/edit">{t('competeNeedsLink')} →</Link></p>}
  </section>
}
