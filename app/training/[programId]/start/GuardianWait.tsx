import Link from 'next/link'
import { useTranslations } from 'next-intl'

// Under 11 (ADR-017 decision 8): instead of the days, how a guardian confirms, using the link that
// already exists (/guardian, sql/21). Once it is accepted this page shows the days.
export default function GuardianWait({ email, requested, programId }: { email: string; requested: boolean; programId: string }) {
  const t = useTranslations('training.wait')
  return <>
    <h1 className="ui-h1" style={{ marginTop: 6 }}>{t('title')}</h1>
    <p className="tr-intro">{t(requested ? 'requested' : 'text')}</p>
    {!requested && <ol className="tr-wait">
      <li>{t('step1')}</li>
      <li>{t('step2', { email })}</li>
      <li>{t('step3')}</li>
    </ol>}
    <p className="tr-intro"><Link href="/profile/edit">{t('wrongDate')}</Link></p>
    <div className="tr-dock"><div className="tr-dock-inner">
      {requested
        ? <Link className="ui-btn ui-btn-primary" href="/guardian">{t('accept')}</Link>
        // A full load of this page: it reads the request again.
        : <a className="ui-btn ui-btn-primary" href={`/training/${programId}/start`}>{t('check')}</a>}
    </div></div>
  </>
}
