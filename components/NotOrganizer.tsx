import Link from 'next/link'
import { useTranslations } from 'next-intl'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

// What an account without organizer access sees at /dashboard and /dashboard/results instead
// of being sent back to the home page with no word (UX mockup v4-A). The account can ask
// for organizer access itself (ADR-013, /organizer-request) and draft tournaments while it
// waits; browsing open tournaments stays the second choice.
export default function NotOrganizer() {
  const t = useTranslations('notOrganizer')
  return <GlassPage header={<PageHeader />} kicker={t('eyebrow')} title={t('title')}>
    <section className="gp-card gp-stack">
      <p className="gp-muted">{t('text')}</p>
      <p className="gp-muted">{t('meanwhile')}</p>
      <Link className="ui-btn ui-btn-primary" href="/organizer-request">{t('requestCta')}</Link>
      <Link className="ui-btn ui-btn-ghost" href="/tournaments">{t('cta')}</Link>
    </section>
  </GlassPage>
}
