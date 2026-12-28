'use client'

import { useEffect, useRef } from 'react'
import { captchaTrouble, type CaptchaTrouble } from '@/lib/captcha'

// T19. Cloudflare Turnstile, rendered explicitly. A token is single-use and lives 300 s,
// so the parent bumps `resetSignal` after every auth request (sent, refused or failed)
// and the widget issues a fresh one. See docs/research/supabase-captcha-turnstile-2026-09-29.md.

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptLoad: Promise<TurnstileApi> | null = null

// Cloudflare asks that the script be loaded from its own URL, never bundled or proxied.
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptLoad) {
    scriptLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      // Forgotten, so another try asks for it again.
      const failed = (why: string) => { scriptLoad = null; script.remove(); reject(new Error(`turnstile ${why}`)) }
      script.src = TURNSTILE_SCRIPT
      script.async = true
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : failed('missing'))
      script.onerror = () => failed('load failed')
      document.head.appendChild(script)
    })
  }
  return scriptLoad
}

export default function TurnstileWidget({ siteKey, language, label, onToken, onTrouble, resetSignal }: {
  siteKey: string
  language: string
  label: string
  onToken: (token: string | null) => void
  // `code` is Cloudflare's own, when it gave one. It tries again by itself, so this can be called many times, and a
  // token can still follow.
  onTrouble: (trouble: CaptchaTrouble, code?: string) => void
  resetSignal: number
}) {
  const container = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  // The latest callbacks, so the widget is rendered once and never re-created on re-render.
  const tokenHandler = useRef(onToken)
  const troubleHandler = useRef(onTrouble)
  useEffect(() => { tokenHandler.current = onToken; troubleHandler.current = onTrouble }, [onToken, onTrouble])

  useEffect(() => {
    let cancelled = false
    const failed = (trouble: CaptchaTrouble, code?: string) => { tokenHandler.current(null); troubleHandler.current(trouble, code) }
    // On a very slow line the script may still come after this, and then it goes on by itself.
    const slow = window.setTimeout(() => failed('blocked'), 15000)
    loadTurnstile().catch(() => null).then(api => {
      window.clearTimeout(slow)
      if (cancelled || !container.current) return
      if (!api) { failed('blocked'); return }
      widgetId.current = api.render(container.current, {
        sitekey: siteKey,
        language,
        size: 'flexible',
        callback: (token: string) => tokenHandler.current(token),
        'expired-callback': () => tokenHandler.current(null),
        'error-callback': (code: unknown) => { failed(captchaTrouble(code), String(code)); return true },
        'unsupported-callback': () => failed('unsupported'),
      })
    }).catch(() => failed('site')) // it refused the key itself
    return () => {
      cancelled = true
      window.clearTimeout(slow)
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current)
      widgetId.current = null
      tokenHandler.current(null)
    }
  }, [siteKey, language])

  const firstSignal = useRef(resetSignal)
  useEffect(() => {
    if (resetSignal === firstSignal.current) return
    tokenHandler.current(null)
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current)
  }, [resetSignal])

  return <div aria-label={label} ref={container} role="group" style={{ margin: '14px 0 4px', minHeight: 65 }} />
}
