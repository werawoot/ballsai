import Link from 'next/link'
import { useTranslations } from 'next-intl'
import type { HealthGate } from '@/lib/health-age'

/** In place of a form that is not open to this person yet (lib/health-age.ts): why, and one way on. */
export default function AdultsOnly({ gate, className, buttonClass = 'gl-btn gl-btn-primary' }: { gate: Exclude<HealthGate, 'open'>; className?: string; buttonClass?: string }) {
  const t = useTranslations('adultsOnly')
  return <section className={className} role="note">
    <h2 style={{ fontSize: 18, lineHeight: 1.4, margin: 0 }}>{t('title')}</h2>
    <p style={{ lineHeight: 1.6, margin: '6px 0 14px' }}>{t(gate)}</p>
    <Link className={buttonClass} href={gate === 'young' ? '/today' : '/profile/edit'}>{t(gate === 'young' ? 'toToday' : 'toProfile')}</Link>
  </section>
}
