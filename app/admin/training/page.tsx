import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { FUNNEL_DAYS, funnelDays, funnelSteps } from '@/lib/training/funnel'
import '../organizers/organizers.css'
import './training.css'

// How far new accounts get in training (owner, 23 Dec 2026): where people stop, before inviting
// more of them. Totals from sql/126 only, counted from rows the app already keeps; nothing new is
// collected about anyone. app/admin/layout.tsx and the function both check for an admin.
const LABEL = { signed_up: 'signedUp', athletes: 'athletes', started: 'started', trained: 'trained', trained_3: 'trained3', returned: 'returned' } as const

export default async function AdminTrainingPage(props: { searchParams: Promise<{ days?: string }> }) {
  const days = funnelDays((await props.searchParams).days)
  const [t, supabase] = await Promise.all([getTranslations('adminTraining'), createServerSupabaseClient()])
  const { data, error } = await supabase.rpc('admin_training_funnel', { p_days: days })
  const steps = error ? null : funnelSteps(data)
  const top = steps?.[0].count ?? 0

  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>
      <nav className="at-range" aria-label={t('range')}>
        {FUNNEL_DAYS.map(item => <Link className={`ao-page-link${item === days ? ' is-on' : ''}`} aria-current={item === days ? 'page' : undefined} href={`/admin/training?days=${item}`} key={item}>{t('days', { count: item })}</Link>)}
      </nav>
      {!steps && <p className="ao-alert" role="status">{error?.code === 'PGRST202' ? t('notReady') : t('failed')}</p>}
      {steps && top === 0 && <p className="ao-alert" role="status">{t('empty')}</p>}
      {steps && top > 0 && <>
        <ol className="at-steps">
          {steps.map(step => <li key={step.key}>
            <p><span>{t(LABEL[step.key])}</span><b>{step.count.toLocaleString()}</b></p>
            <i aria-hidden="true"><span style={{ width: `${step.count / top * 100}%` }} /></i>
            {step.percent !== null && <small>{t(step.key === 'trained_3' || step.key === 'returned' ? 'shareTrained' : 'share', { percent: step.percent })}</small>}
          </li>)}
        </ol>
        <p className="ao-muted">{t('recentNote')}</p>
      </>}
    </main>
  )
}
