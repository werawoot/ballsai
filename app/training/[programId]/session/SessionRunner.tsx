'use client'

import { Pitch, FlipClock } from '@/app/training/Stadium'
import WeekRing from '@/app/training/WeekRing'
import { weekLine } from '@/lib/training/today-page'

import { useSessionClock } from '@/app/training/use-session-clock'
import { useWakeLock } from '@/app/training/use-wake-lock'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { DrillDemo } from '@/app/training/DrillMotion'
import ShareSession from '@/app/training/ShareSession'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Check, CheckCircle2, Pause, Play, ShieldCheck, SkipForward, Sun, Volume2, VolumeX } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { EFFORT_LEVELS, finishStep, guidedSummary, sessionPlans, skipDrill, startGuided, stepMinutes, tickGuided, wholeDrills, writtenSets, type Effort, type GuidedRun } from '@/lib/training/guided-run'
import { gateRefusal } from '@/lib/training/age-gate'
import type { ProgrammeEnd } from '@/lib/training/programme-end'
import { saveSession } from '@/lib/training/save-session'
import { deviceStore, dropRun, keepRun, readRun, savedSteps, type SavedRun } from '@/lib/training/saved-run'
import { tryClock } from '@/lib/training/try'
import { useBeep } from '../../use-beep'

type Drill = { id: string; image: string; motion: string; name: string; dose: string; doseEn: string; how: string; seconds: number }
type Stage = 'ready' | 'run' | 'finish' | 'done'

// The guided session (owner, 12 Dec 2026: "เริ่มจอฝึกสด"; ADR-017 decision 9): the plan and one
// start button, then one drill at a time with a big timer, every set timed and the next starting by
// itself, a beep for the last three seconds and for each new step, skip and pause; then what was
// done, how hard it felt (optional), and one save. No pain question (ADR-017 decision 13).
// The save is one insert (lib/training/save-session.ts): a retry or a double tap changes nothing.
// "Very hard" last time (lastEffort) opens an easier plan, one set less per drill, and the athlete can
// switch back to the full one (ADR-017: flexible).
// "Short on time" (/today, ?short=1) is the first drills, one set each, in about five minutes; it is a
// session of the week like any other, saved with its real time.
// A session under way is kept on this phone (lib/training/saved-run.ts) until it is saved, so a reload or
// the back button offers it again, paused where it stopped.
export default function SessionRunner({ askEffort = true, offerEffort = false, week, startShort = false, programId, enrollmentId, userId, today, drills: programDrills, heading, plannedToday, alreadyDone, lastEffort, after }: {
  programId: string; enrollmentId: string; userId: string; today: string; drills: Drill[]
  heading: { code: string; title: string; week: string }; plannedToday: boolean; alreadyDone: boolean; lastEffort?: number | null
  /** Under 20, or without the consent, the question is not asked (sql/144, sql/138); `offerEffort`: an adult who may give it. */
  askEffort?: boolean; offerEffort?: boolean
  week?: { done: number; planned: number } | null; startShort?: boolean
  after: { done: number; total: number; next: string | null; end: ProgrammeEnd | null }
}) {
  const labels = useTranslations('todayPage')
  const tc = useTranslations('consent')
  const t = useTranslations('training')
  const router = useRouter()
  const plans = useMemo(() => sessionPlans(programDrills.map(drill => ({ seconds: drill.seconds, doseEn: drill.doseEn })), lastEffort), [programDrills, lastEffort])
  const { canEase } = plans
  const [easier, setEasier] = useState(canEase)
  const fullPlan = easier ? plans.easier : plans.full
  const canShorten = stepMinutes(plans.short) < stepMinutes(fullPlan)
  const [wantShort, setWantShort] = useState(startShort)
  const short = wantShort && canShorten
  const steps = short ? plans.short : fullPlan
  // A short session is a run of its first drills only: what it lists, counts and shares.
  const drills = useMemo(() => short ? programDrills.slice(0, new Set(plans.short.map(step => step.drill)).size) : programDrills, [short, programDrills, plans])
  const [stage, setStage] = useState<Stage>(alreadyDone ? 'done' : 'ready')
  const [run, setRun] = useState<GuidedRun>(() => startGuided(steps))
  const [playing, setPlaying] = useState(false)
  // Paused by the athlete's tap: the drill on the screen stands still until they go on, or to the next drill.
  const [held, setHeld] = useState(false)
  const [effort, setEffort] = useState<Effort | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // Set once the save lands here; the refreshed page then also reports today as done.
  const [unverified, setUnverified] = useState(false)
  const [finishedNow, setFinishedNow] = useState(false)
  const { sound, setSound, beep, wake } = useBeep()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const mine = useMemo(() => ({ userId, enrollmentId, date: today }), [userId, enrollmentId, today])
  // The session this phone kept, if any: storage exists only in the browser, so it shows after the first render.
  const [kept, setKept] = useState<SavedRun | null>(null)
  useEffect(() => { if (alreadyDone) dropRun(deviceStore, mine); else setKept(readRun(deviceStore, mine, plans)) }, [alreadyDone, mine, plans])
  const summary = guidedSummary(run, steps, drills.length)
  // What the check-in records: a one-set session claims only the drills the programme writes as one set.
  const recorded = short ? wholeDrills(run, steps, drills) : summary.drillsDone
  // Ended with something to save: from here only the save is missing.
  const ended = stage === 'finish' && summary.drillsDone > 0

  // Focus follows a new screen, not the first load: the page header comes first for a keyboard.
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current) headingRef.current?.focus()
    shown.current = true
  }, [stage])

  // The timer follows the wall clock, not the count of interval ticks: a phone that throttles a
  // background tab, or wakes from a locked screen, catches up to the seconds that really passed.
  const ticking = stage === 'run' && !run.finished
  const advance = useCallback((seconds: number) => {
    setRun(current => {
      if (!current) return current
      let next = current
      for (let i = 0; i < seconds && !next.finished; i++) next = tickGuided(next, steps)
      return next
    })
  }, [steps])
  const clock = useSessionClock(playing && ticking, advance)

  useWakeLock(playing && ticking)
  useEffect(() => { if (stage === 'run' || stage === 'finish') keepRun(deviceStore, mine, plans, { short, easier, run, drills: recorded, ended }) }, [stage, mine, plans, short, easier, run, recorded, ended])

  // Sounds and the end follow the timer's state, so a skipped drill and a counted one sound the same.
  const last = useRef<GuidedRun>(run)
  useEffect(() => {
    const before = last.current
    last.current = run
    if (stage !== 'run') return
    if (run.finished && !before.finished) { beep(1320, 400); setPlaying(false); setStage('finish'); return }
    if (run.step !== before.step) beep(1320, 250)
    else if (playing && run.left <= 3 && run.left > 0 && run.left !== before.left) beep(880, 120)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  const togglePlay = () => {
    if (!playing) wake()
    else clock.flush()
    setHeld(playing)
    setPlaying(on => !on)
  }
  // The written dose stays; where today has fewer sets than it says, the line says so.
  const setsToday = (index: number) => {
    const dose = drills[index].doseEn
    const { sets: planned, eachSide } = writtenSets(dose, easier)
    const sets = short ? 1 : planned
    if (sets === writtenSets(dose).sets) return ''
    return ` · ${t(eachSide ? 'guided.setsTodaySide' : 'guided.setsToday', { sets })}`
  }
  const begin = () => { dropRun(deviceStore, mine); setKept(null); clock.reset(); setRun(startGuided(steps)); setPlaying(false); setHeld(false); setStage('run') }
  const goOn = (saved: SavedRun) => { clock.reset(); setEasier(saved.easier); setWantShort(saved.short); setRun(saved.run); setPlaying(false); setStage(saved.ended ? 'finish' : 'run') }
  const stop = () => { clock.flush(); setPlaying(false); setStage('finish') }

  const save = async () => {
    if (saving || summary.drillsDone === 0) return
    setSaving(true)
    setError('')
    const saved = await saveSession(createClient(), { ...mine, seconds: summary.seconds, drills: recorded }, askEffort ? effort : null)
    if (!saved.ok) { const refused = gateRefusal(saved.error); setError(refused ? t(`gate.${refused}`) : t('session.failed')); setSaving(false); return }
    dropRun(deviceStore, mine)
    setUnverified(!saved.already && !saved.verified)
    setFinishedNow(saved.verified)
    setStage('done')
    router.refresh()
  }

  if (stage === 'done') return <div className="tr-center" role="status">
    {finishedNow ? <Pitch pose="win" label={t('illustration')} /> : <span className="tr-big"><CheckCircle2 size={44} aria-hidden="true" /></span>}
    <h1 className="ui-h1" ref={headingRef} tabIndex={-1}>{alreadyDone && !finishedNow && !unverified ? t('session.alreadyDone') : after.end === 'completed' ? t('done.completed') : t('done.title')}</h1>
    {unverified && <p role="alert" className="tr-error">{t('guided.unverified')}</p>}
    {finishedNow && <div className="tr-result"><b>{tryClock(summary.seconds).padStart(5, '0')}</b>{labels('timeLabel')}</div>}
    {week && <div className="done-ring"><WeekRing done={week.done} planned={week.planned} title={week.done >= week.planned ? labels('ringFull') : labels('ringTitle', { done: week.done, planned: week.planned })} note={week.done >= week.planned ? labels('ringTitle', { done: week.done, planned: week.planned }) : labels(weekLine(week).key, { left: weekLine(week).left })} /></div>}
    <p>{t('done.text', { done: after.done, total: after.total })}{after.next ? ` · ${t('done.next', { date: after.next })}` : ''}</p>
    {finishedNow && <ShareSession seconds={summary.seconds} done={summary.drillsDone} total={drills.length} oneSet={short} />}
    <span className="ui-chip is-self" style={{ marginTop: 10 }}>{t('done.self')}</span>
    <p className="tr-self">{t('done.selfNote')}</p>
    {offerEffort && finishedNow && <Link className="ty-link" href="/profile/edit#health">{tc('offerEffort')}</Link>}
    {/* Back to the day (/today), where the next session of the day, or what follows a finished programme, is one tap away. */}
    <Link className="ui-btn ui-btn-primary" href="/today" style={{ marginTop: 12, maxWidth: 320 }}>{after.end ? t('done.whatNext') : t('done.backToToday')}</Link>
    <Link className="ui-btn ui-btn-ghost" href={`/training/${programId}`} style={{ marginTop: 10, maxWidth: 320 }}>{t('done.backToProgram')}</Link>
  </div>

  if (stage === 'ready') return <div className="ty gl"><section className="ty-wrap ty-ask" aria-labelledby="gd-ready">
    <p className="ty-eyebrow">{heading.week}</p>
    <h1 id="gd-ready" className="ty-h1" ref={headingRef} tabIndex={-1}>{short ? t('guided.shortTitle', { minutes: stepMinutes(steps) }) : heading.title}</h1>
    <p className="ty-sub">{short ? t('guided.shortPlan', { count: drills.length }) : t('guided.plan', { count: drills.length, minutes: stepMinutes(steps) })}</p>
    {kept && <div className="gd-kept">
      <p role="status"><b>{t(kept.ended ? 'guided.kept.finishedTitle' : 'guided.kept.title')}</b>
        {kept.ended
          ? t('guided.kept.finishedAt', { time: tryClock(kept.run.elapsed) })
          : t('guided.kept.at', { name: programDrills[savedSteps(plans, kept)[kept.run.step].drill].name, time: tryClock(kept.run.elapsed) })}</p>
      <button className="gl-btn gl-btn-primary ty-wide" onClick={() => goOn(kept)} type="button">{t(kept.ended ? 'guided.kept.save' : 'guided.kept.goOn')}</button>
    </div>}
    {!plannedToday && <p className="ty-note">{t('session.notToday')}</p>}
    <div className="ty-heat"><Sun size={18} aria-hidden="true" /><span><b>{t('session.heatTitle')}</b> {t('session.heatText')}</span></div>
    <p className="ty-care"><ShieldCheck size={18} aria-hidden="true" /><span>{t('session.careText')}</span></p>
    {canEase && !short && <div className="gd-easier">
      <p role="status">{easier ? t('guided.easierNote') : t('guided.fullNote')}</p>
      <button className="ty-link" onClick={() => setEasier(on => !on)} type="button">{easier ? t('guided.useFull') : t('guided.useEasier')}</button>
    </div>}
    <button className={`gl-btn ${kept ? 'gl-btn-secondary' : 'gl-btn-primary'} ty-wide`} disabled={steps.length === 0} onClick={begin} type="button">{kept ? t('guided.kept.again') : short ? t('guided.shortStart') : t('guided.start')}</button>
    {canShorten && <button className="ty-link" onClick={() => setWantShort(on => !on)} type="button">{short ? t('guided.shortBack') : t('guided.shortOffer', { minutes: stepMinutes(plans.short) })}</button>}
    <h2 className="gd-list-title">{t('guided.listTitle')}</h2>
    <ol className="gd-list">
      {drills.map((drill, index) => <li key={drill.id}>
        <Image alt="" height={48} src={drill.image} unoptimized width={64} />
        <span><b>{drill.name}</b><small>{drill.dose}{setsToday(index)} · <Link href={`/training/drills/${drill.id}`}>{t('session.source')}</Link></small></span>
      </li>)}
    </ol>
  </section></div>

  if (stage === 'finish') {
    const complete = run.finished && summary.drillsDone === drills.length
    return <div className="ty gl"><section className="ty-wrap ty-center" aria-labelledby="gd-finish">
      <h1 id="gd-finish" className="ty-h1" ref={headingRef} tabIndex={-1}>{complete ? t(short ? 'guided.shortComplete' : 'guided.completeTitle') : t('guided.stoppedTitle')}</h1>
      <p className="ty-mega" aria-label={t('guided.trained', { time: tryClock(summary.seconds) })}>{tryClock(summary.seconds)}</p>
      <dl className="ty-stats">
        <div><dt>{t('guided.timeLabel')}</dt><dd>{tryClock(summary.seconds)}</dd></div>
        <div><dt>{t(short ? 'guided.shortDrills' : 'guided.drillsDone')}</dt><dd>{summary.drillsDone}/{drills.length}</dd></div>
      </dl>
      {summary.drillsDone === 0
        ? <>
            <p className="ty-sub">{t('guided.nothingDone')}</p>
            <button className="gl-btn gl-btn-primary ty-wide" onClick={begin} type="button">{t('guided.again')}</button>
          </>
        : <>
            {askEffort && <fieldset className="gd-effort">
              <legend>{t('guided.effortQ')}</legend>
              <div>{EFFORT_LEVELS.map(level => <button aria-pressed={effort === level} className={effort === level ? 'is-on' : undefined} key={level} onClick={() => setEffort(current => current === level ? null : level)} type="button">{t(`guided.effort.${level}`)}</button>)}</div>
              <small>{t('guided.effortHint')}</small>
            </fieldset>}
            {error && <p className="tr-error" role="alert">{error}</p>}
            <button className="gl-btn gl-btn-primary ty-wide" disabled={saving} onClick={save} type="button">{saving ? t('session.saving') : t('guided.save')}</button>
          </>}
      {!run.finished && <button className="ty-link" onClick={() => setStage('run')} type="button">{t('guided.resume')}</button>}
      <Link className="ty-link" href={`/training/${programId}`}>{t('done.backToProgram')}</Link>
    </section></div>
  }

  const step = steps[run.step]
  const drill = step ? drills[step.drill] : null
  if (!step || !drill) return null
  const nextDrill = drills[step.drill + 1]
  const ring = 100 - (100 * run.left) / Math.max(1, step.seconds)
  return <div className="ty gl"><section className="ty-wrap ty-run" aria-labelledby="gd-drill">
    <div className="ty-run-top">
      <span className="ty-chip">{t('try.drillOf', { step: step.drill + 1, total: drills.length })}{step.sets > 1 ? ` · ${step.rest ? t('guided.rest') : t('guided.set', { set: step.set, sets: step.sets })}` : ''}</span>
      <button aria-label={sound ? t('try.soundOff') : t('try.soundOn')} aria-pressed={!sound} className="ty-round" onClick={() => setSound(on => !on)} type="button">
        {sound ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
      </button>
    </div>
    <h1 id="gd-drill" className="ty-h2" ref={headingRef} tabIndex={-1}>{step.rest ? t('guided.restTitle') : drill.name}</h1>
    <p className="ty-sr" aria-live="polite">{run.step > 0 ? (step.rest ? t('guided.restTitle') : t('guided.nowSet', { name: drill.name, set: step.set, sets: step.sets })) : ''}</p>
    <p className="ty-dose">{drill.dose}{setsToday(step.drill)}</p>
    {/* It shows the drill before the set starts, moves while the timer runs, and stands still on a pause or a rest. */}
    <DrillDemo drill={drill} moving={!step.rest && !held} />
    <FlipClock left={run.left} label={t('try.secondsLeft', { count: run.left })} remaining={100 - ring} rest={step.rest} />
    <ol className="ty-dots" aria-hidden="true">{drills.map((item, index) => <li key={item.id} className={index < step.drill ? 'is-done' : index === step.drill ? 'is-on' : undefined} />)}</ol>
    <div className="ty-controls">
      <button className="gl-btn gl-btn-primary ty-play" onClick={togglePlay} type="button">
        {playing ? <><Pause size={20} aria-hidden="true" />{t('guided.pause')}</> : <><Play size={20} aria-hidden="true" />{run.elapsed > 0 || run.step > 0 ? t('try.resume') : t('try.start')}</>}
      </button>
      <button aria-label={t('guided.skip')} className="ty-round is-big" onClick={() => { clock.flush(); setHeld(false); setRun(current => current.step === run.step ? skipDrill(current, steps) : current) }} type="button"><SkipForward size={22} aria-hidden="true" /></button>
    </div>
    {/* A set counted in reps ("8 times") can end before its time: it counts as done, with the time that ran. */}
    {!step.rest && <button className="gl-btn gl-btn-secondary ty-wide gd-set-done" onClick={() => { clock.flush(); setRun(current => current.step === run.step ? finishStep(current, steps) : current) }} type="button"><Check size={20} aria-hidden="true" />{t('guided.setDone')}</button>}
    <p className="ty-next">{nextDrill ? t('try.next', { name: nextDrill.name }) : t('try.last')}</p>
    <button className="ty-link" onClick={stop} type="button">{t('guided.finishNow')}</button>
  </section></div>
}
