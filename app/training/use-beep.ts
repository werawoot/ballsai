'use client'

import { useEffect, useRef, useState } from 'react'

// The timer's beeps, shared by the first try and the guided session. Browsers start sound only
// from a tap, so `wake` is called by Play itself; on a device without audio the timer still runs.
export function useBeep() {
  const [sound, setSound] = useState(true)
  const audio = useRef<AudioContext | null>(null)
  useEffect(() => () => { void audio.current?.close() }, [])

  const wake = () => {
    try {
      audio.current ??= new AudioContext()
      void audio.current.resume()
    } catch { /* no audio on this device */ }
  }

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

  return { sound, setSound, beep, wake }
}
