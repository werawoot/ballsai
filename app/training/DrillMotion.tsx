'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Pause, Play } from 'lucide-react'
import styles from './drill-motion.module.css'

/** The device asks for less motion, or for less data (Android's data saver; an iPhone does not say). */
const wantsStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)

// A drill that moves (owner, 26 Dec 2026: "ขยับตามท่าที่กำลังฝึก"): a short silent loop over its still picture,
// which is the loop's first frame. The still is what shows until the loop can play, when it cannot (an old phone, no
// signal, battery saver), and when the device asks for less motion or less data: it is not even sent the loop.
// The button stops and starts it (WCAG 2.2.2); a phone that starts no video by itself starts one from a tap.
export default function DrillMotion({ image, motion, moving = true, alt = '', sizes, priority, compact }: {
  image: string; motion: string; moving?: boolean; alt?: string; sizes: string; priority?: boolean
  /** The button shows its sign only. */
  compact?: boolean
}) {
  const t = useTranslations('training.drill')
  const video = useRef<HTMLVideoElement>(null)
  // What the screen, or the reader's last tap, wants; a phone may stop the loop for its own reasons.
  const wanted = useRef(false)
  const [shown, setShown] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const want = useCallback((on: boolean) => {
    wanted.current = on
    const loop = video.current
    if (!loop) return
    if (!on) { loop.pause(); return }
    // Phones start a video without a tap only when it is silent, and React does not write `muted` into the page.
    loop.muted = true
    loop.play().catch(() => {})
  }, [])
  useEffect(() => { want(moving && !wantsStill()) }, [moving, want])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && wanted.current) want(true) }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [want])
  const label = t(playing ? 'stopMotion' : 'playMotion')

  return <>
    <Image alt={alt} fill priority={priority} sizes={sizes} src={image} unoptimized />
    {!failed && <>
      <video aria-hidden="true" className={shown ? `${styles.loop} ${styles.shown}` : styles.loop} loop muted playsInline preload="none" ref={video} src={motion} tabIndex={-1}
        onError={() => setFailed(true)} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} onPlaying={() => setShown(true)} />
      <button aria-label={compact ? label : undefined} className={compact ? `${styles.button} ${styles.small}` : styles.button} onClick={() => want(Boolean(video.current?.paused))} type="button">
        {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{!compact && label}
      </button>
    </>}
  </>
}

/** The drill on a timer's screen: the big picture, over its words. */
export function DrillDemo({ drill, moving }: { drill: { id: string; image: string; motion: string; how: string }; moving: boolean }) {
  return <figure className="ty-demo">
    <span className="ty-demo-img"><DrillMotion compact image={drill.image} key={drill.id} motion={drill.motion} moving={moving} sizes="(max-width: 560px) 100vw, 520px" /></span>
    <figcaption>{drill.how}</figcaption>
  </figure>
}
