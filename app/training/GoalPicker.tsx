'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Activity, CalendarCheck, Target, Zap, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { navigateFresh } from '@/lib/fresh-navigation'
import { announceNavigation } from '@/lib/site-nav'
import { FRESH_NAVIGATION_CEILING_MS, FRESH_NAVIGATION_GRACE_MS } from '@/lib/use-fresh-navigation'
import { gateRefusal } from '@/lib/training/age-gate'
import { TRAINING_GOALS, type TrainingGoal } from '@/lib/training/goals'

// The goal step before choosing a programme (ADR-015, owner 8 Nov 2026). One tap saves it
// through set_my_training_goal (SQL95), which ends the old goal and starts the new one at once.

// Once only: both timers may come due, and a second load would restart the first.
const reloadPage = (href: string, done: { current: boolean }) => {
  if (done.current) return
  done.current = true
  window.location.replace(new URL(href, window.location.href).href)
}

const ICONS: Record<TrainingGoal, LucideIcon> = { ball_control: Target, strength: Activity, speed: Zap, consistency: CalendarCheck }

export default function GoalPicker({ current, returnTo }: { current: TrainingGoal | null; returnTo: string }) {
  const t = useTranslations('training.goals')
  const gate = useTranslations('training.gate')
  const router = useRouter()
  const [saving, setSaving] = useState<TrainingGoal | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The goal just saved, until the page shows it. Next sometimes cancels the navigation that
  // brings the new page (6 of 20 full runs of scripts/e2e/athlete-flow.mjs, docs/e2e.md, 14 Nov
  // 2026), or leaves it pending after its data has arrived; the save itself has landed. The
  // navigation runs in a transition: once it has ended and this picker still shows the old goal,
  // the page is loaded again in full after a short grace. While it is still on its way nothing
  // reloads (a slow phone), unless the new goal is still not on screen at the ceiling, when a
  // pending navigation is taken as stuck (owner, 14 and 15 Nov 2026: 6 s, so a slow phone under
  // 6 s is never loaded twice and a stuck one waits at most about 6 s). On success the page drops the
  // picker, which clears both timers. It watches the goal on screen rather than the URL
  // (useFreshNavigation), since the destination can be the page already open.
  const [pending, setPending] = useState<TrainingGoal | null>(null)
  const [navigating, startNavigation] = useTransition()
  const reloaded = useRef(false)
  useEffect(() => {
    if (!pending || pending === current || navigating) return
    const timer = window.setTimeout(() => reloadPage(returnTo, reloaded), FRESH_NAVIGATION_GRACE_MS)
    return () => window.clearTimeout(timer)
  }, [pending, current, navigating, returnTo])
  useEffect(() => {
    if (!pending || pending === current) return
    const timer = window.setTimeout(() => reloadPage(returnTo, reloaded), FRESH_NAVIGATION_CEILING_MS)
    return () => window.clearTimeout(timer)
  }, [pending, current, returnTo])

  async function choose(goal: TrainingGoal) {
    setSaving(goal)
    setError(null)
    const { error: rpcError } = await createClient().rpc('set_my_training_goal', { p_goal: goal })
    setSaving(null)
    if (rpcError) {
      const refused = gateRefusal(rpcError)
      setError(refused ? gate(refused) : (rpcError.message ?? '').includes('TRAINING_GOAL_NO_ATHLETE') ? t('needAthlete') : t('failed'))
      return
    }
    setPending(goal)
    announceNavigation(returnTo)
    startNavigation(() => navigateFresh(router, returnTo))
  }

  return <section className="tg-goal-pick" aria-labelledby="tg-goal-title" aria-busy={navigating} data-return={returnTo}>
    <h2 id="tg-goal-title" className="tg-h2">{t('title')}</h2>
    <p className="tg-goal-lead">{t('lead')}</p>
    <ul className="tg-goal-options">
      {TRAINING_GOALS.map(goal => {
        const Icon = ICONS[goal]
        return <li key={goal}>
          <button type="button" className={`tg-goal-option${current === goal ? ' is-on' : ''}`} aria-pressed={current === goal} disabled={saving !== null} onClick={() => choose(goal)}>
            <Icon size={22} aria-hidden="true" />
            <span><b>{t(`options.${goal}.label`)}</b><small>{t(`options.${goal}.hint`)}</small></span>
          </button>
        </li>
      })}
    </ul>
    {saving && <p className="tg-note" role="status">{t('saving')}</p>}
    {error && <p className="tg-note is-error" role="alert">{error}</p>}
  </section>
}
