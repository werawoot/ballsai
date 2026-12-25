import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { InAppBrowser } from '@/lib/in-app-browser'
import './outside-browser.css'

// Shown only to someone who opened the page inside another app (owner, 25 Dec 2026). LINE follows a
// link that asks for the phone's own browser; in any other app, or when LINE did not (`tried`), it
// says which menu to use. A plain <a>: the app has to see a real page load, not a client one.
export default function OutsideBrowser({ app, href, tried, why }: { app: InAppBrowser; href: string; tried: boolean; why: 'login' | 'try' }) {
  const t = useTranslations('inApp')
  return <aside className="ob" aria-labelledby="ob-title">
    <p className="ob-title" id="ob-title">{t(`title.${app}`)}</p>
    <p>{t(`why.${why}`)}</p>
    {app === 'line' && !tried
      ? <a className="ob-go" href={href}><ExternalLink size={18} aria-hidden="true" />{t('open')}</a>
      : <p className="ob-menu">{t('menu')}</p>}
  </aside>
}
