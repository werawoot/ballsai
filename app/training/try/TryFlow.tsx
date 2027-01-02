'use client'

import { Pitch, FlipClock } from '@/app/training/Stadium'

import { useSessionClock } from '@/app/training/use-session-clock'
import { useWakeLock } from '@/app/training/use-wake-lock'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DrillDemo } from '@/app/training/DrillMotion'
import ShareSession from '@/app/training/ShareSession'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Pause, Play, ShieldCheck, SkipForward, Sun, Volume2, VolumeX } from 'lucide-react'
import type { Band } from '@/lib/training/content'
import { useBeep } from '../use-beep'
import { thaiDate } from '@/lib/athlete-private'
import { keepTry, tabStore } from '@/lib/training/first-try'
import { skipRun, startRun, tickRun, tryClock, type Run } from '@/lib/training/try'

type TryDrill = { id: string; image: string; motion: string; name: string; dose: string; how: string; seconds: number }
export type TryProgram = { id: string; title: string; minutes: number; drills: TryDrill[] }
export type TryBand = { key: string; band: Band; ages: string; note: string }
type Stage = 'band' | 'goal' | 'ready' | 'run' | 'done'

// The guest's first session. Every answer stays in this component's memory and nothing is sent; only
// the tap on "sign up" keeps the result on this device (lib/training/first-try.ts). After two answers the plan is ready and one button starts it
// (no pain question, owner 11 Dec 2026). The timer runs the drills one after another with a beep
// for the last three seconds and for each new drill; the sound can be turned off.
export default function TryFlow({ bands, goals, choice, programs, notice }: {
  bands: TryBand[]
  notice?: ReactNode
  goals: { key: string; label: string; hint: string }[]
  choice: Record<string, string>
  programs: Record<string, TryProgram>
}) {
  const t = useTranslations('training')
  const [stage, setStage] = useState<Stage>('band')
  const [adult, setAdult] = useState(false)
  // Under 11 signs up only with a guardian (ADR-017 decision 8, not built yet), so this answer gets no
  // shortcut past the role question.
  const [under10, setUnder10] = useState(false)
  const [band, setBand] = useState<Band | null>(null)
  const [goal, setGoal] = useState<string | null>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [playing, setPlaying] = useState(false)
  const [held, setHeld] = useState(false) // as in SessionRunner
  const { sound, setSound, beep, wake } = useBeep()
  const heading = useRef<HTMLHeadingElement>(null)

  const program = band ? programs[choice[`${band}:${goal ?? ''}`]] : null
  const drills = useMemo(() => program?.drills ?? [], [program])

  // Focus follows a new screen, not the first load: the page header comes first for a keyboard.
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current) heading.current?.focus()
    shown.current = true
  }, [stage])

  const ticking = Boolean(run && !run.finished)
  const advance = useCallback((seconds: number) => {
    setRun(current => {
      if (!current) return current
      let next = current
      for (let i = 0; i < seconds && !next.finished; i++) next = tickRun(next, drills)
      return next
    })
  }, [drills])
  const clock = useSessionClock(playing && ticking, advance)
  useWakeLock(playing && ticking)

  // Sounds and the end follow the timer's state, so a skipped drill and a counted one sound the same.
  const last = useRef<Run | null>(null)
  useEffect(() => {
    const before = last.current
    last.current = run
    if (!run || !before) return
    if (run.finished && !before.finished) { beep(1320, 400); setPlaying(false); setStage('done'); return }
    if (run.index !== before.index) beep(1320, 250)
    else if (playing && run.left <= 3 && run.left > 0 && run.left !== before.left) beep(880, 120)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  // Browsers start sound only from a tap, so the context is made (or woken) by Play itself.
  const togglePlay = () => {
    if (!playing) wake()
    else clock.flush()
    setHeld(playing)
    setPlaying(on => !on)
  }

  const begin = () => { clock.reset(); setRun(startRun(drills)); setPlaying(false); setHeld(false); setStage('run') }
  const restart = () => { setRun(null); setPlaying(false); setBand(null); setGoal(null); setStage('band') }

  if (stage === 'band') return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    {notice && <div className="ty-notice">{notice}</div>}
    <p className="ty-eyebrow">{t('try.step', { step: 1 })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.bandQ')}</h1>
    <p className="ty-sub">{t('try.bandHint')}</p>
    <div className="ty-choices">
      {bands.map(item => <button className="ty-choice" key={item.key} onClick={() => { setAdult(item.key === 'adult'); setUnder10(item.key === 'under10'); setBand(item.band); setStage('goal') }} type="button">
        <span><b>{item.ages}</b><small>{item.note}</small></span>
      </button>)}
    </div>
    <p className="ty-note">{t('try.nothingSaved')}</p>
  </section>

  if (stage === 'goal') return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    <p className="ty-eyebrow">{t('try.step', { step: 2 })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.goalQ')}</h1>
    <div className="ty-choices">
      {goals.map((item, index) => <button className="ty-choice" key={item.key} onClick={() => { setGoal(item.key); setStage('ready') }} type="button">
        <span><b>{item.label}</b><small>{item.hint}</small></span>
        <span className="ty-choice-num" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      </button>)}
    </div>
    <button className="ty-link" onClick={() => setStage('band')} type="button">{t('try.back')}</button>
  </section>

  // The plan, the heat advice, one button. No pain question first (owner, 11 Dec 2026, ADR-017 decision 13).
  if (stage === 'ready' && program) return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    <p className="ty-eyebrow">{t('try.programLine', { title: program.title, count: drills.length })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.readyTitle')}</h1>
    <p className="ty-sub">{t('try.trialTime', { time: tryClock(drills.reduce((sum, d) => sum + d.seconds, 0)) })}</p>
    {adult && <div className="ty-adult">
      <p>{t('try.adultGuide')}</p>
      {(goal === 'strength' || goal === 'ball_control') && <button type="button" className="ty-link"
        onClick={() => setGoal(goal === 'strength' ? 'ball_control' : 'strength')}>
        {t(goal === 'strength' ? 'try.withBall' : 'try.warmup')}
      </button>}
    </div>}
    <div className="ty-heat"><Sun size={18} aria-hidden="true" /><span><b>{t('session.heatTitle')}</b> {t('session.heatText')}</span></div>
    <p className="ty-care"><ShieldCheck size={18} aria-hidden="true" /><span>{t('session.careText')}</span></p>
    <button className="gl-btn gl-btn-primary ty-wide" onClick={begin} type="button">{t('try.readyGo')}</button>
    <h2 className="gd-list-title">{t('guided.listTitle')}</h2>
    <ol className="gd-list">{drills.map(d => <li key={d.id}>
      <Image alt="" height={48} src={d.image} unoptimized width={64} />
      <span><b>{d.name}</b><small>{tryClock(d.seconds)}</small></span>
    </li>)}</ol>
    <button className="ty-link" onClick={() => setStage('goal')} type="button">{t('try.back')}</button>
  </section>

  if (stage === 'done' && program && run) {
    // "Complete" only when every drill's time ran out; skipped drills are not counted as done.
    const finished = run.finished && run.completed === drills.length
    return <section className="ty-wrap ty-center" aria-labelledby="ty-done">
      <p className="ty-h1">{finished ? t('try.doneEyebrow') : t('try.stoppedEyebrow')}</p>
      {finished && <Pitch pose="win" label={t('illustration')} />}
      <p className="ty-mega" aria-hidden="true">{tryClock(run.elapsed).padStart(5, '0')}</p>
      <h1 id="ty-done" className="ty-sr" ref={heading} tabIndex={-1}>{t('try.doneTitle', { time: tryClock(run.elapsed) })}</h1>
      <dl className="ty-stats">
        <div><dt>{t('try.drillsLabel')}</dt><dd>{run.completed}/{drills.length}</dd></div>
        <div><dt>{t('try.programLabel')}</dt><dd>{program.title}</dd></div>
      </dl>
      {run.elapsed > 0 && <ShareSession seconds={run.elapsed} done={run.completed} total={drills.length} oneSet />}
      <p className="ty-note">{t('try.oneSet', { minutes: program.minutes })}</p>
      <p className="ty-sub">{run.completed > 0 ? t('try.keepBySignUp') : t('try.notSaved')}</p>
      <Link className="gl-btn gl-btn-primary ty-wide" onClick={() => keepTry(tabStore, { programId: program.id, date: thaiDate(new Date()), seconds: run.elapsed, drills: run.completed })} href={`/login?next=${encodeURIComponent(`/training/${program.id}${under10 ? '' : '/start'}`)}`}>{t('try.signUp')}</Link>
      <button className="ty-link" onClick={restart} type="button">{t('try.again')}</button>
    </section>
  }

  if (stage !== 'run' || !program || !run) return null
  const drill = drills[run.index]
  const next = drills[run.index + 1]
  const ring = 100 - (100 * run.left) / Math.max(1, drill.seconds)
  return <section className="ty-wrap ty-run" aria-labelledby="ty-drill">
    <div className="ty-run-top">
      <span className="ty-chip">{t('try.drillOf', { step: run.index + 1, total: drills.length })}</span>
      <button aria-label={sound ? t('try.soundOff') : t('try.soundOn')} aria-pressed={!sound} className="ty-round" onClick={() => setSound(on => !on)} type="button">
        {sound ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
      </button>
    </div>
    <h1 id="ty-drill" className="ty-h2" ref={heading} tabIndex={-1}>{drill.name}</h1>
    <p className="ty-sr" aria-live="polite">{run.index > 0 ? t('try.nowDrill', { name: drill.name }) : ''}</p>
    <p className="ty-dose">{t('try.oneSetDose', { dose: drill.dose })}</p>
    <DrillDemo drill={drill} moving={!held} />
    <FlipClock left={run.left} label={t('try.secondsLeft', { count: run.left })} remaining={100 - ring} />
    <ol className="ty-dots" aria-hidden="true">{drills.map((item, index) => <li key={item.id} className={index < run.index ? 'is-done' : index === run.index ? 'is-on' : undefined} />)}</ol>
    <div className="ty-controls">
      <button className="gl-btn gl-btn-primary ty-play" onClick={togglePlay} type="button">
        {playing ? <><Pause size={20} aria-hidden="true" />{t('try.pause')}</> : <><Play size={20} aria-hidden="true" />{run.elapsed > 0 || run.index > 0 ? t('try.resume') : t('try.start')}</>}
      </button>
      <button aria-label={t('try.skip')} className="ty-round is-big" onClick={() => { clock.flush(); setHeld(false); setRun(current => current && current.index === run.index ? skipRun(current, drills) : current) }} type="button"><SkipForward size={22} aria-hidden="true" /></button>
    </div>
    <p className="ty-next">{next ? t('try.next', { name: next.name }) : t('try.last')}</p>
    <button className="ty-link" onClick={() => { clock.flush(); setPlaying(false); setStage('done') }} type="button">{t('try.finishEarly')}</button>
  </section>
}
