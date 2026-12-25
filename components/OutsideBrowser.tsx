'use client'

import { useSyncExternalStore } from 'react'
import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { InAppBrowser } from '@/lib/in-app-browser'
import { holdsTry, tabStore } from '@/lib/training/first-try'
import './outside-browser.css'

const nothingChanges = () => () => {}

// Shown only to someone who opened the page inside another app (owner, 25 Dec 2026;
// docs/research/in-app-browsers-2026-12-25.md). LINE follows a link that asks for the phone's own
// browser; in any other app, or when LINE did not (`tried`), it says which menu to use. A plain <a>: the
// app has to see a real page load, not a client one.
// A first try is kept in this tab only (lib/training/first-try.ts), so on /login someone who has one is
// told that the email code, not the way out, keeps it.
export default function OutsideBrowser({ app, href, tried, why }: { app: InAppBrowser; href: string; tried: boolean; why: 'login' | 'try' }) {
  const t = useTranslations('inApp')
  const holds = useSyncExternalStore(nothingChanges, () => holdsTry(tabStore), () => false)
  return <aside className="ob" aria-labelledby="ob-title">
    <p className="ob-title" id="ob-title">{t(`title.${app}`)}</p>
    <p>{t(`why.${why}`)}</p>
    {holds && why === 'login' && <p className="ob-strong">{t('keepsTry')}</p>}
    {app === 'line' && !tried
      ? <a className="gl-btn gl-btn-secondary" href={href}><ExternalLink size={18} aria-hidden="true" />{t('open')}</a>
      : <p className="ob-strong">{t('menu')}</p>}
  </aside>
}
