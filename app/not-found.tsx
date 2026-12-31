import Link from 'next/link'
import { useTranslations } from 'next-intl'
import './glass.css'

export default function NotFound() {
  const t = useTranslations('fallback')
  return (
    <main className="site-fallback gl">
      <p className="site-fallback-kicker">DOENSAI.COM · 404</p>
      <h1>{t('notFoundTop')}<br /><em>{t('notFoundBottom')}</em></h1>
      <p>{t('notFoundBody')}</p>
      <div className="site-fallback-actions">
        <Link href="/athletes">{t('findAthletes')}</Link>
        <Link href="/">{t('home')}</Link>
      </div>
    </main>
  )
}
