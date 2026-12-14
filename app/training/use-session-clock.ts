import { useCallback, useEffect, useRef } from 'react'

// Charge elapsed time once, including when the browser coalesces background timers.
// Keep the fractional second through pauses but discard it on a new session.
export function useSessionClock(active: boolean, advance: (seconds: number) => void) {
  const last = useRef<number | null>(null)
  const remainder = useRef(0)
  const flush = useCallback(() => {
    if (last.current === null) return
    const now = Date.now()
    const ms = remainder.current + Math.max(0, now - last.current)
    last.current = now
    remainder.current = ms % 1000
    if (ms >= 1000) advance(Math.floor(ms / 1000))
  }, [advance])

  useEffect(() => {
    if (!active) return
    last.current = Date.now()
    const id = window.setInterval(flush, 250)
    document.addEventListener('visibilitychange', flush)
    return () => {
      last.current = null
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [active, flush])

  return { flush, reset: () => { remainder.current = 0 } }
}
