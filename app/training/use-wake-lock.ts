import { useEffect } from 'react'

// Keeps the screen on while a session's timer runs, where the browser allows it (Screen Wake Lock
// API). The browser lets go of it whenever the page is hidden (a message, another app), so it is
// asked for again when the page comes back.
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: { release: () => Promise<void> } | null = null
    let over = false
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(value => { if (over) void value.release(); else lock = value }).catch(() => {})
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => { over = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}) }
  }, [active])
}
