import { useTranslations } from 'next-intl'
import { Shield } from 'lucide-react'
import PageHeader from '@/components/PageHeader'

export default function PrivacyPage() {
  const t = useTranslations('privacyNotice')
  return (
    <main className="bds-page" style={{ background: '#f8f8f8', minHeight: '100vh', paddingBottom: 40 }}>
      <PageHeader back={{ href: '/login', label: t('login') }} />

      <div className="bds-content" style={{ padding: 20, maxWidth: 760, margin: '0 auto' }}>
        <div className="bds-card" style={{ background: 'white', borderRadius: 16, border: '1.5px solid #e5e5e5', padding: 24, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#CC0001', fontFamily: 'var(--font-oswald)', fontSize: 22, fontWeight: 800, marginBottom: 12 }}>
            <Shield size={22} /> {t('title')}
          </div>
          <p style={{ fontSize: 13, color: '#888', marginBottom: 20 }}>{t('intro')}</p>

          {([0,1,2,3,4,5,6,7,8,9] as const).map(i => (
            <section key={i} id={i === 9 ? 'rights' : undefined} style={{ borderTop: '1px solid #f0f0f0', paddingTop: 14, marginTop: 14 }}>
              <h2 style={{ fontSize: 15, fontWeight: 800, color: '#111', marginBottom: 6 }}>{t(`h${i}`)}</h2>
              <p style={{ fontSize: 14, color: '#555', lineHeight: 1.8 }}>{t(`b${i}`)}</p>
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}
