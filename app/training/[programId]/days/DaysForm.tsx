'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Bed } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { tournamentDateRange } from '@/lib/tournament-dates'
import type { Band } from '@/lib/training/content'
import type { Enrollment } from '@/lib/training/data'
import { bangkokToday } from '@/lib/public-tournaments'
import { sendUnsaved } from '@/lib/training/save-session'
import { deviceStore, unsavedRuns } from '@/lib/training/saved-run'
import { MIN_REST_DAYS, changeDays, checkWeekdays, planOf, plannedDays, trainingProgress } from '@/lib/training/schedule'

const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

// The new weekdays, and what they mean before they are saved: the next session, the last one, and that what is trained
// stays. One update writes all of it (sql/130), and only over the days this page showed: another tab's newer change is never
// lost. A session finished with no signal goes in first, so the days it kept stay kept.
export default function DaysForm({ enrollment, checkins, band, perWeek, weeks, programId, today, userId }: {
  enrollment: Enrollment; checkins: string[]; band: Band; perWeek: number; weeks: number; programId: string; today: string; userId: string
}) {
  const t = useTranslations('training')
  const locale = useLocale()
  const router = useRouter()
  const [days, setDays] = useState<number[]>([...enrollment.weekdays].sort())
  const [saving, setSaving] = useState(false)
  const [wrong, setWrong] = useState<'failed' | 'newer' | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const result = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (saved !== null) result.current?.focus() }, [saved])

  const check = checkWeekdays(days, { band, perWeek })
  const same = days.join() === [...enrollment.weekdays].sort().join()
  const changed = (trained: string[]) => { const { from, kept } = changeDays({ ...planOf(enrollment), weeks, checkins: trained, today }); return { weekdays: days, days_from: from, kept_dates: kept } }
  const outlook = (trained: string[]) => {
    const plan = { ...enrollment, ...(same ? {} : changed(trained)) }
    return { ...trainingProgress({ ...planOf(plan), weeks, checkins: trained, today }), last: plannedDays(plan, weeks).at(-1) }
  }
  const after = check.ok ? outlook(checkins) : null
  const date = (day: string | null | undefined) => day ? tournamentDateRange(locale, day) : '—'
  const toggle = (day: number) => setDays(current => current.includes(day) ? current.filter(item => item !== day) : [...current, day].sort())

  const save = async () => {
    if (saving || same || !after) return
    setSaving(true); setWrong(null)
    const stop = (why: 'failed' | 'newer') => { setSaving(false); setWrong(why); if (why === 'newer') router.refresh() }
    // Left open past midnight: the page is read again before anything is worked out from its "today".
    if (bangkokToday() !== today) return stop('newer')
    const db = createClient()
    const sent = await sendUnsaved(db, unsavedRuns(deviceStore, userId, today).filter(session => session.enrollmentId === enrollment.id))
    if (!sent) return stop('failed')
    const trained = [...checkins, ...sent.saved], next = changed(trained)
    const mine = () => db.from('training_enrollments')
    const asShown = mine().update(next).eq('athlete_id', userId).eq('id', enrollment.id).eq('status', 'active').eq('weekdays', `{${enrollment.weekdays.join()}}`)
    await (enrollment.days_from ? asShown.eq('days_from', enrollment.days_from) : asShown.is('days_from', null))
    // Read back: the answer may have been lost though it was saved, or another tab may have been first.
    const { data: row } = await mine().select('*').eq('athlete_id', userId).eq('id', enrollment.id).maybeSingle()
    if (!row) return stop('failed')
    if (row.status !== 'active' || row.days_from !== next.days_from || row.weekdays.join() !== days.join()) {
      const untouched = row.status === 'active' && row.days_from === enrollment.days_from && row.weekdays.join() === enrollment.weekdays.join()
      return stop(untouched ? 'failed' : 'newer')
    }
    const now = outlook(trained)
    setSaving(false)
    setSaved(date(now.today && !now.doneToday ? now.today : now.next))
    router.refresh()
  }

  if (saved !== null) return <><h1 className="ui-h1" style={{ marginTop: 6 }}>{t('days.title')}</h1><section className="ui-card tr-mine">
    <p ref={result} role="status" tabIndex={-1}><b>{t('days.done')}</b> {t('days.nextIs', { date: saved })}</p>
    <Link className="ui-btn ui-btn-primary" href="/today">{t('done.backToToday')}</Link>
  </section></>

  return <>
    <h1 className="ui-h1" style={{ marginTop: 6 }}>{t('days.title')}</h1>
    <p className="tr-intro">{t('days.intro', { count: perWeek })}</p>
    <div className="tr-days" role="group" aria-label={t('days.title')}>
      {WEEK.map(day => <button aria-label={t(`schedule.daysLong.d${day}`)} aria-pressed={days.includes(day)} disabled={saving || (!days.includes(day) && days.length >= perWeek)} key={day} onClick={() => toggle(day)} type="button">{t(`schedule.days.d${day}`)}</button>)}
    </div>
    <p className="tr-rule"><Bed size={16} aria-hidden="true" /><span>{t('schedule.rest', { count: MIN_REST_DAYS[band] })}</span></p>
    <div aria-live="polite">{after && <dl className="ui-card tr-kv" style={{ marginTop: 12 }}>
      <dt>{t('days.next')}</dt><dd>{date(after.today && !after.doneToday ? after.today : after.next)}</dd>
      <dt>{t('schedule.last')}</dt><dd>{date(after.last)}</dd>
      <dt>{t('days.kept')}</dt><dd>{t(after.done ? 'days.keptValue' : 'days.keptNone', { done: after.done, total: after.total })}</dd>
    </dl>}</div>
    {wrong && <p className="tr-error" role="alert">{t(`days.${wrong}`)}</p>}
    <div className="tr-dock"><div className="tr-dock-inner">
      <button className="ui-btn ui-btn-primary" disabled={saving || same || !check.ok} onClick={save} type="button">
        {t(saving ? 'schedule.saving' : check.ok ? same ? 'days.same' : 'days.save' : 'schedule.pickMore', { count: perWeek - days.length })}
      </button>
      <Link className="ui-btn ui-btn-ghost" href={`/training/${programId}`}>{t('days.keep')}</Link>
    </div></div>
  </>
}
