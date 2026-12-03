'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Hand, Pause, Play, SkipForward, Sun, Volume2, VolumeX } from 'lucide-react'
import type { Band } from '@/lib/training/content'
import { skipRun, startRun, tickRun, tryClock, type Run } from '@/lib/training/try'

type TryDrill = { id: string; image: string; name: string; dose: string; how: string; seconds: number }
export type TryProgram = { id: string; title: string; minutes: number; drills: TryDrill[] }
export type TryBand = { key: Band; label: string; ages: string }
type Stage = 'band' | 'goal' | 'gate' | 'pain' | 'run' | 'done'

// The guest's first session. Every answer stays in this component's memory: nothing is sent,
// nothing is kept in the browser, and the pain answer only decides whether the timer starts
// (docs/training-flow-v1.md, rule 2). The timer runs the drills one after another with a beep
// for the last three seconds and for each new drill; the sound can be turned off.
export default function TryFlow({ bands, goals, choice, programs }: {
  bands: TryBand[]
  goals: { key: string; label: string; hint: string }[]
  choice: Record<string, string>
  programs: Record<string, TryProgram>
}) {
  const t = useTranslations('training')
  const [stage, setStage] = useState<Stage>('band')
  const [band, setBand] = useState<Band | null>(null)
  const [goal, setGoal] = useState<string | null>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [playing, setPlaying] = useState(false)
  const [sound, setSound] = useState(true)
  const audio = useRef<AudioContext | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const program = band ? programs[choice[`${band}:${goal ?? ''}`]] : null
  const drills = useMemo(() => program?.drills ?? [], [program])

  // Focus follows a new screen, not the first load: the page header comes first for a keyboard.
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current) heading.current?.focus()
    shown.current = true
  }, [stage])
  useEffect(() => () => { void audio.current?.close() }, [])

  const beep = (frequency: number, ms: number) => {
    if (!sound) return
    try {
      if (!audio.current || audio.current.state !== 'running') return
      const osc = audio.current.createOscillator()
      const gain = audio.current.createGain()
      osc.frequency.value = frequency
      gain.gain.value = 0.08
      osc.connect(gain).connect(audio.current.destination)
      osc.start()
      osc.stop(audio.current.currentTime + ms / 1000)
    } catch { /* no audio on this device: the timer still runs */ }
  }

  const ticking = Boolean(run && !run.finished)
  useEffect(() => {
    if (!playing || !ticking) return
    const id = setInterval(() => setRun(current => current && tickRun(current, drills)), 1000)
    return () => clearInterval(id)
  }, [playing, ticking, drills])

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
    if (!playing) {
      try {
        audio.current ??= new AudioContext()
        void audio.current.resume()
      } catch { /* no audio on this device: the timer still runs */ }
    }
    setPlaying(on => !on)
  }

  const begin = () => { setRun(startRun(drills)); setPlaying(false); setStage('run') }
  const restart = () => { setRun(null); setPlaying(false); setBand(null); setGoal(null); setStage('band') }

  if (stage === 'band') return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    <p className="ty-eyebrow">{t('try.step', { step: 1 })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.bandQ')}</h1>
    <p className="ty-sub">{t('try.bandHint')}</p>
    <div className="ty-choices">
      {bands.map(item => <button className="ty-choice" key={item.key} onClick={() => { setBand(item.key); setStage('goal') }} type="button">
        <span><b>{item.ages}</b><small>{item.label}</small></span>
        <span className="ty-choice-num" aria-hidden="true">{item.label}</span>
      </button>)}
    </div>
    <p className="ty-note">{t('try.nothingSaved')}</p>
  </section>

  if (stage === 'goal') return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    <p className="ty-eyebrow">{t('try.step', { step: 2 })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.goalQ')}</h1>
    <div className="ty-choices">
      {goals.map((item, index) => <button className="ty-choice" key={item.key} onClick={() => { setGoal(item.key); setStage('gate') }} type="button">
        <span><b>{item.label}</b><small>{item.hint}</small></span>
        <span className="ty-choice-num" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      </button>)}
    </div>
    <button className="ty-link" onClick={() => setStage('band')} type="button">{t('try.back')}</button>
  </section>

  if (stage === 'gate' && program) return <section className="ty-wrap ty-ask" aria-labelledby="ty-q">
    <p className="ty-eyebrow">{t('try.programLine', { title: program.title, count: drills.length })}</p>
    <h1 id="ty-q" className="ty-h1" ref={heading} tabIndex={-1}>{t('session.gateTitle')}</h1>
    <p className="ty-sub">{t('session.gateText')}</p>
    <div className="ty-heat"><Sun size={18} aria-hidden="true" /><span><b>{t('session.heatTitle')}</b> {t('session.heatText')}</span></div>
    <div className="ty-choices">
      <button className="ty-choice" onClick={begin} type="button"><span><b>{t('session.noPain')}</b></span></button>
      <button className="ty-choice" onClick={() => setStage('pain')} type="button"><span><b>{t('session.pain')}</b></span></button>
    </div>
    <p className="ty-note">{t('painStop')}</p>
  </section>

  if (stage === 'pain') return <section className="ty-wrap ty-center" role="status">
    <span className="ty-badge" aria-hidden="true"><Hand size={36} /></span>
    <h1 className="ty-h1" ref={heading} tabIndex={-1}>{t('session.painTitle')}</h1>
    <p className="ty-sub">{t('session.painText')}</p>
    <Link className="gl-btn gl-btn-secondary ty-wide" href="/training">{t('session.painBack')}</Link>
  </section>

  if (stage === 'done' && program && run) {
    // "Complete" only when every drill's time ran out; skipped drills are not counted as done.
    const finished = run.finished && run.completed === drills.length
    return <section className="ty-wrap ty-center" aria-labelledby="ty-done">
      <p className="ty-eyebrow">{finished ? t('try.doneEyebrow') : t('try.stoppedEyebrow')}</p>
      <p className="ty-mega" aria-hidden="true">{tryClock(run.elapsed)}</p>
      <h1 id="ty-done" className="ty-h1" ref={heading} tabIndex={-1}>{t('try.doneTitle', { time: tryClock(run.elapsed) })}</h1>
      <dl className="ty-stats">
        <div><dt>{t('try.drillsLabel')}</dt><dd>{run.completed}/{drills.length}</dd></div>
        <div><dt>{t('try.programLabel')}</dt><dd>{program.title}</dd></div>
      </dl>
      <p className="ty-note">{t('try.oneSet', { minutes: program.minutes })}</p>
      <p className="ty-sub">{t('try.notSaved')}</p>
      <Link className="gl-btn gl-btn-primary ty-wide" href={`/login?next=${encodeURIComponent(`/training/${program.id}`)}`}>{t('try.signUp')}</Link>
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
    <div className="ty-timer">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="45" className="ty-ring-bg" />
        <circle cx="50" cy="50" r="45" className="ty-ring" pathLength={100} strokeDasharray="100" strokeDashoffset={ring} />
      </svg>
      <p role="timer" aria-label={t('try.secondsLeft', { count: run.left })}><span className="ty-mega">{run.left}</span><small>{t('try.seconds')}</small></p>
    </div>
    <ol className="ty-dots" aria-hidden="true">{drills.map((item, index) => <li key={item.id} className={index < run.index ? 'is-done' : index === run.index ? 'is-on' : undefined} />)}</ol>
    <div className="ty-controls">
      <button className="gl-btn gl-btn-primary ty-play" onClick={togglePlay} type="button">
        {playing ? <><Pause size={20} aria-hidden="true" />{t('try.pause')}</> : <><Play size={20} aria-hidden="true" />{run.elapsed > 0 || run.index > 0 ? t('try.resume') : t('try.start')}</>}
      </button>
      <button aria-label={t('try.skip')} className="ty-round is-big" onClick={() => setRun(current => current && skipRun(current, drills))} type="button"><SkipForward size={22} aria-hidden="true" /></button>
    </div>
    <p className="ty-next">{next ? t('try.next', { name: next.name }) : t('try.last')}</p>
    <figure className="ty-demo">
      <span className="ty-demo-img"><Image alt="" fill sizes="(max-width: 560px) 100vw, 520px" src={drill.image} unoptimized /></span>
      <figcaption>{drill.how}</figcaption>
    </figure>
    <button className="ty-link" onClick={() => { setPlaying(false); setStage('done') }} type="button">{t('try.finishEarly')}</button>
  </section>
}
