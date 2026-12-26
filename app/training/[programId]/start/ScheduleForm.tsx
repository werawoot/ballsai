'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Bed } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { savedAnswers } from '@/lib/onboarding'
import { ACTIVE_SPORT } from '@/lib/season'
import { useFreshNavigation } from '@/lib/use-fresh-navigation'
import { MIN_REST_DAYS, checkWeekdays, countsThisWeek, sessionDates } from '@/lib/training/schedule'
import { tournamentDateRange } from '@/lib/tournament-dates'
import type { Band } from '@/lib/training/content'
import { gateRefusal, needsGuardian } from '@/lib/training/age-gate'
import { birthDateIssue } from '@/lib/athlete-private'
import { dropTry, readTry, tabStore, type FirstTry } from '@/lib/training/first-try'
import { tryClock } from '@/lib/training/try'

// Pick the weekdays. The rest days are kept by the rules in lib/training/schedule.ts and
// again by the database; a second press while saving does nothing. A first try kept at sign-up
// (lib/training/first-try.ts) is offered here as today's session, and saved only if the person ticks it: on a shared phone the
// try may be someone else's.
// Someone who came straight from signing up (lib/training/start-path.ts) becomes an athlete here, on
// confirming: the same private profile /welcome makes. The page says so, with the way to another role.
// Whoever has no birth date yet gives one: 11 and over go on alone; under 11 only the private profile is
// saved, and the page then waits for a guardian (lib/training/age-gate.ts, sql/127).
// `ended`: enrolments whose sessions are over (lib/training/programme-end.ts). Starting a programme marks them
// finished first: the same programme can then start a new round, and they stop counting against the limit of
// three. Their check-ins stay, and marking them twice changes nothing. `startDate` is today, or tomorrow for someone
// who already trained today in a programme that has ended or was stopped (newRoundStart).
export default function ScheduleForm({ ended, startDate, programId, band, perWeek, weeks, minutes, today, userId, isAthlete, asksBirthDate, guardianAccepted }: { ended: string[]; startDate: string; programId: string; band: Band; perWeek: number; weeks: number; minutes: number; today: string; userId: string; isAthlete: boolean; asksBirthDate: boolean; guardianAccepted: boolean }) {
  const t = useTranslations('training')
  const locale = useLocale()
  const router = useRouter()
  const { go } = useFreshNavigation(router)
  const [days, setDays] = useState<number[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // Three programmes run already: the way to them, where one can be stopped.
  const [full, setFull] = useState(false)
  const [tried, setTried] = useState<FirstTry | null>(null)
  // The schedule is saved but the try is not: the next press saves only the try, on the same days.
  const [enrolled, setEnrolled] = useState(false)
  const [countTry, setCountTry] = useState(false)
  const [birthDate, setBirthDate] = useState('')
  const birthDateWrong = birthDate !== '' && birthDateIssue(birthDate, today) !== null
  const ready = !asksBirthDate || (birthDate !== '' && !birthDateWrong)
  const guardianFirst = asksBirthDate && ready && !guardianAccepted && needsGuardian(birthDate, today)
  // sessionStorage exists only in the browser, so the offer appears after the first render.
  useEffect(() => { setTried(readTry(tabStore, programId, today)) }, [programId, today])
  const WEEK = [0, 1, 2, 3, 4, 5, 6] as const
  const check = checkWeekdays(days, { band, perWeek })
  const plan = useMemo(() => (check.ok ? sessionDates(startDate, days, weeks) : []), [check.ok, startDate, days, weeks])

  // Starting after this week's last chosen day leaves no planned session for the try to count as.
  const canCount = startDate === today && (!check.ok || countsThisWeek(days, today))

  const toggle = (day: number) => setDays(current => current.includes(day) ? current.filter(item => item !== day) : current.length >= perWeek ? current : [...current, day].sort((a, b) => a - b))

  const save = async () => {
    if (!ready || saving || (!check.ok && !guardianFirst)) return
    setSaving(true)
    setError('')
    setFull(false)
    const db = createClient()
    if (asksBirthDate || !isAthlete) {
      const born = asksBirthDate ? { birth_date: birthDate } : {}
      const saveBirthDate = async () => asksBirthDate ? (await db.from('athlete_profiles').update(born).eq('user_id', userId)).error : null
      const makeProfile = async () => {
        const { error: made } = await db.from('athlete_profiles').insert({ user_id: userId, display_name: '', sport: ACTIVE_SPORT, ...born })
        // 23505: made a moment ago, by another tab or the press before this one; its other fields are kept.
        return made?.code === '23505' ? saveBirthDate() : made
      }
      const profileError = await (isAthlete ? saveBirthDate() : makeProfile())
      if (profileError) { setError(t('schedule.failed')); setSaving(false); return }
      // The answers /welcome would have saved, only where no role was chosen. If this fails the profile
      // is still saved, and /welcome simply asks at the next sign-in.
      if (!isAthlete) await db.from('profiles').update({ onboarding_completed_at: new Date().toISOString(), ...savedAnswers('athlete', ACTIVE_SPORT, false) }).eq('id', userId).is('onboarding_persona', null)
    }
    // Under 11: nothing is started. The page, read again, says how a guardian confirms.
    if (guardianFirst) { dropTry(tabStore); setSaving(false); router.refresh(); return }
    if (ended.length > 0 && !enrolled) {
      const { error: endError } = await db.from('training_enrollments').update({ status: 'finished' }).eq('athlete_id', userId).in('id', ended)
      if (endError) { setError(t('schedule.failed')); setSaving(false); return }
    }
    const { error: insertError } = enrolled ? { error: null } : await db.from('training_enrollments')
      .insert({ athlete_id: userId, program_id: programId, weekdays: days, start_date: startDate })
    if (insertError) {
      const message = insertError.message ?? ''
      const refused = gateRefusal(insertError)
      const limit = message.includes('TRAINING_ACTIVE_LIMIT')
      setFull(limit)
      setError(refused ? t(`gate.${refused}`) : limit ? t('schedule.limit') : insertError.code === '23505' ? t('schedule.already') : t('schedule.failed'))
      if (insertError.code !== '23505') { setSaving(false); return }
    }
    setEnrolled(true)
    if (tried && countTry && canCount) {
      // drills_done 0: a try runs one set of each drill, so it claims no finished drill, only its real time.
      const { data: started } = await db.from('training_enrollments').select('id')
        .eq('athlete_id', userId).eq('program_id', programId).eq('status', 'active').maybeSingle()
      const { error: tryError } = started
        ? await db.from('training_checkins').insert({ enrollment_id: started.id, athlete_id: userId, session_date: tried.date, drills_done: 0, seconds_trained: tried.seconds })
        : { error: { code: 'not_found' } }
      // 23505: today is already checked in, so there is nothing left to save.
      if (tryError && tryError.code !== '23505') { setError(t('schedule.tryFailed')); setSaving(false); return }
    }
    dropTry(tabStore)
    go(startDate === today ? `/training/${programId}/session` : '/today')
  }

  return <>
    <h1 className="ui-h1" style={{ marginTop: 6 }}>{t('schedule.title')}</h1>
    <p className="tr-intro">{t('schedule.intro', { count: perWeek })}</p>
    <div className="tr-days" role="group" aria-label={t('schedule.title')}>
      {WEEK.map(day => <button aria-label={t(`schedule.daysLong.d${day}`)} aria-pressed={days.includes(day)} disabled={enrolled} key={day} onClick={() => toggle(day)} type="button">{t(`schedule.days.d${day}`)}</button>)}
    </div>
    <p className="tr-rule"><Bed size={16} aria-hidden="true" /><span>{t('schedule.rest', { count: MIN_REST_DAYS[band] })}</span></p>
    {check.ok && <dl className="ui-card tr-kv" style={{ marginTop: 12 }}>
      <dt>{t('schedule.first')}</dt><dd>{tournamentDateRange(locale, plan[0])}</dd>
      <dt>{t('schedule.last')}</dt><dd>{tournamentDateRange(locale, plan[plan.length - 1])}</dd>
      <dt>{t('schedule.total')}</dt><dd>{t('schedule.totalValue', { count: plan.length, minutes })}</dd>
    </dl>}
    {tried && <label className="tr-first-try">
      <input checked={countTry && canCount} disabled={saving || !canCount} onChange={event => setCountTry(event.target.checked)} type="checkbox" />
      <span><b>{t('schedule.tryCount', { time: tryClock(tried.seconds) })}</b><small>{canCount ? t('schedule.tryHint') : t('schedule.tryNoDay')}</small></span>
    </label>}
    {asksBirthDate && <div className="tr-born">
      <label htmlFor="tr-birth-date">{t('schedule.birthDate')}</label>
      <input aria-describedby="tr-birth-date-help" aria-invalid={birthDateWrong} disabled={saving || enrolled} id="tr-birth-date" max={today} onChange={event => setBirthDate(event.target.value)} type="date" value={birthDate} />
      <small className={birthDateWrong ? 'is-wrong' : undefined} id="tr-birth-date-help" role="status">{t(birthDateWrong ? 'schedule.birthDateWrong' : guardianFirst ? 'schedule.guardianFirst' : 'schedule.birthDateHint')}</small>
    </div>}
    {!isAthlete && <p className="tr-intro">{t('schedule.becomesAthlete')} <Link href="/welcome?again=1">{t('schedule.otherRole')}</Link></p>}
    {error && <p className="tr-error" role="alert">{error}{full && <> <Link className="tap-44" href="/training?tab=mine">{t('schedule.limitLink')}</Link></>}</p>}
    <div className="tr-dock"><div className="tr-dock-inner">
      <button className="ui-btn ui-btn-primary" disabled={!ready || saving || (!check.ok && !guardianFirst)} onClick={save} type="button">
        {saving ? t('schedule.saving') : guardianFirst ? t('schedule.askGuardian') : check.ok ? t(ready ? 'schedule.confirm' : 'schedule.confirmAge') : t('schedule.pickMore', { count: perWeek - days.length })}
      </button>
    </div></div>
  </>
}
