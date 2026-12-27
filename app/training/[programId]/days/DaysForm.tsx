'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Bed } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { tournamentDateRange } from '@/lib/tournament-dates'
import type { Band } from '@/lib/training/content'
import type { Enrollment } from '@/lib/training/data'
import { MIN_REST_DAYS, changeDays, checkWeekdays, planOf, trainingProgress } from '@/lib/training/schedule'

const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

// The new weekdays, and what they mean before they are saved: the next session, the last one, and that what is trained
// stays. One update writes all of it (sql/130), so a second press, or a lost answer pressed again, ends the same.
export default function DaysForm({ enrollment, checkins, band, perWeek, weeks, programId, today, userId }: {
  enrollment: Enrollment; checkins: string[]; band: Band; perWeek: number; weeks: number; programId: string; today: string; userId: string
}) {
  const t = useTranslations('training')
  const locale = useLocale()
  const router = useRouter()
  const [days, setDays] = useState<number[]>([...enrollment.weekdays].sort())
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const result = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (saved !== null) result.current?.focus() }, [saved])

  const check = checkWeekdays(days, { band, perWeek })
  const same = days.join() === [...enrollment.weekdays].sort().join()
  const now = planOf(enrollment)
  const change = useMemo(() => changeDays({ ...planOf(enrollment), weeks, checkins, today }), [enrollment, weeks, checkins, today])
  const after = check.ok ? trainingProgress({ ...now, ...(same ? {} : { weekdays: days, change }), weeks, checkins, today }) : null
  const date = (day: string | null | undefined) => day ? tournamentDateRange(locale, day) : '—'
  const toggle = (day: number) => setDays(current => current.includes(day) ? current.filter(item => item !== day) : [...current, day].sort())

  const save = async () => {
    if (saving || same || !after) return
    setSaving(true); setFailed(false)
    const { data, error } = await createClient().from('training_enrollments')
      .update({ weekdays: days, days_from: change.from, kept_dates: change.kept })
      .eq('athlete_id', userId).eq('id', enrollment.id).eq('status', 'active').select('id')
    setSaving(false)
    // No row and no error: stopped, or signed out, in another tab.
    if (error || !data?.length) { setFailed(true); return }
    setSaved(date(after.today && !after.doneToday ? after.today : after.next))
    router.refresh()
  }

  if (saved !== null) return <section className="ui-card tr-mine">
    <p ref={result} role="status" tabIndex={-1}><b>{t('days.done')}</b> {t('days.nextIs', { date: saved })}</p>
    <Link className="ui-btn ui-btn-primary" href="/today">{t('done.backToToday')}</Link>
  </section>

  return <>
    <h1 className="ui-h1" style={{ marginTop: 6 }}>{t('days.title')}</h1>
    <p className="tr-intro">{t('days.intro', { count: perWeek })}</p>
    <div className="tr-days" role="group" aria-label={t('days.title')}>
      {WEEK.map(day => <button aria-label={t(`schedule.daysLong.d${day}`)} aria-pressed={days.includes(day)} disabled={saving || (!days.includes(day) && days.length >= perWeek)} key={day} onClick={() => toggle(day)} type="button">{t(`schedule.days.d${day}`)}</button>)}
    </div>
    <p className="tr-rule"><Bed size={16} aria-hidden="true" /><span>{t('schedule.rest', { count: MIN_REST_DAYS[band] })}</span></p>
    {after && <dl className="ui-card tr-kv" style={{ marginTop: 12 }}>
      <dt>{t('days.next')}</dt><dd>{date(after.today && !after.doneToday ? after.today : after.next)}</dd>
      <dt>{t('days.kept')}</dt><dd>{t('days.keptValue', { done: after.done, total: after.total })}</dd>
    </dl>}
    {failed && <p className="tr-error" role="alert">{t('days.failed')}</p>}
    <div className="tr-dock"><div className="tr-dock-inner">
      <button className="ui-btn ui-btn-primary" disabled={saving || same || !check.ok} onClick={save} type="button">
        {t(saving ? 'schedule.saving' : check.ok ? same ? 'days.same' : 'days.save' : 'schedule.pickMore', { count: perWeek - days.length })}
      </button>
      <Link className="ui-btn ui-btn-ghost" href={`/training/${programId}`}>{t('days.keep')}</Link>
    </div></div>
  </>
}
