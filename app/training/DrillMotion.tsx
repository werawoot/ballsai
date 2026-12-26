'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Pause, Play } from 'lucide-react'
import { Pitch } from './Stadium'

// A drill that moves (owner, 26 Dec 2026: "ขยับตามท่าที่กำลังฝึก"): a short silent loop over its still picture,
// which is the loop's first frame. The still is what shows until the loop can play, when it cannot (an old phone, no
// signal, battery saver), and for a person whose device asks for less motion: they are not even sent the loop.
export default function DrillMotion({ image, motion, moving = true, alt = '', sizes, priority, button }: {
  image: string; motion: string | null; moving?: boolean; alt?: string; sizes: string; priority?: boolean
  /** Lets the reader stop and start the loop, on a page with no timer to do it. */
  button?: boolean
}) {
  const t = useTranslations('training.drill')
  const video = useRef<HTMLVideoElement>(null)
  const [asked, setAsked] = useState<boolean | null>(null)
  const [shown, setShown] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const loop = video.current
    if (!loop || failed) return
    const wanted = asked ?? (moving && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (!wanted) { loop.pause(); return }
    // Phones start a video without a tap only when it is silent, and React does not write `muted` into the page.
    loop.muted = true
    const play = () => { if (document.visibilityState === 'visible') loop.play().catch(() => {}) }
    play()
    document.addEventListener('visibilitychange', play)
    return () => document.removeEventListener('visibilitychange', play)
  }, [asked, moving, failed])

  return <>
    <Image alt={alt} fill priority={priority} sizes={sizes} src={image} unoptimized />
    {motion && !failed && <>
      <video aria-hidden="true" className={shown ? 'is-shown' : undefined} loop muted playsInline preload="none" ref={video} src={motion} tabIndex={-1}
        onError={() => setFailed(true)} onPause={() => setPlaying(false)} onPlaying={() => { setShown(true); setPlaying(true) }} />
      {button && <button className="tr-motion" onClick={() => setAsked(!playing)} type="button">
        {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{t(playing ? 'stopMotion' : 'playMotion')}
      </button>}
    </>}
  </>
}

/** The drill on a timer's screen. One that moves is the big picture; one that does not yet keeps the illustration
 * above and its still beside the words. */
export function DrillDemo({ drill, moving, label }: { drill: { id: string; image: string; motion: string | null; how: string }; moving: boolean; label: string }) {
  const { motion } = drill
  return <>
    {!motion && <Pitch pose="run" label={label} />}
    <figure className={motion ? 'ty-demo is-moving' : 'ty-demo'}>
      <span className="ty-demo-img"><DrillMotion image={drill.image} key={drill.id} motion={motion} moving={moving} sizes="(max-width: 560px) 100vw, 520px" /></span>
      <figcaption>{drill.how}</figcaption>
    </figure>
  </>
}
