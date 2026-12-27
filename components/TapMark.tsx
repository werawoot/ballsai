'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { NAV_PENDING_WATCHDOG_MS, isPlainPrimaryClick, tappedUrl } from '@/lib/site-nav'

// The link under the finger answers at once (owner, 26 Dec 2026: "กดแล้วตอบสนองทันที"): it dims and beats
// (globals.css, a[data-going]) until its page has arrived, on every page and for a tab that changes only the query.
// SiteNav's line at the top says the same for the whole screen. Its own component, so that reading the query does
// not hold back the bar.
export default function TapMark() {
  const pathname = usePathname()
  const query = useSearchParams()?.toString()
  const marked = useRef<{ link: Element; timer: number } | null>(null)
  useEffect(() => {
    const clear = () => {
      if (!marked.current) return
      window.clearTimeout(marked.current.timer)
      marked.current.link.removeAttribute('data-going')
      marked.current = null
    }
    // A new address, however it came, ends the mark; so does coming back to a page the browser kept.
    clear()
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!link || !isPlainPrimaryClick(event)) return
      // The last tap is the one that counts, even one that leads nowhere new.
      clear()
      if (tappedUrl(event, {
        href: link.getAttribute('href'), target: link.getAttribute('target'),
        download: link.hasAttribute('download'), noProgress: link.hasAttribute('data-no-progress'),
      }, window.location.href) === null) return
      link.setAttribute('data-going', '')
      marked.current = { link, timer: window.setTimeout(clear, NAV_PENDING_WATCHDOG_MS) }
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('pageshow', clear)
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('pageshow', clear); clear() }
  }, [pathname, query])
  return null
}
