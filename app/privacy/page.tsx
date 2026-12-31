import { useTranslations } from 'next-intl'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default function PrivacyPage() {
  const t = useTranslations('privacyNotice')
  return (
    <GlassPage header={<PageHeader back={{ href: '/login', label: t('login') }} />} title={t('title')}>
      <div className="gp-card gp-legal">
        <p className="gp-muted">{t('intro')}</p>
        {([0,1,2,3,4,5,6,7,8,9] as const).map(i => (
          <section key={i} id={i === 9 ? 'rights' : undefined}>
            <h2>{t(`h${i}`)}</h2>
            <p>{t(`b${i}`)}</p>
          </section>
        ))}
      </div>
    </GlassPage>
  )
}
