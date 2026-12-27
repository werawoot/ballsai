'use client'

import { useState, useSyncExternalStore } from 'react'
import { Share, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import BrandMark from './BrandMark'
import { askToInstall, currentInstallWay, hideInstall, watchInstall } from '@/lib/install-app'
import './install-app.css'

// The offer to keep DOENSAI on the phone's home screen (owner, 26 Dec 2026), on /today once the day's training is
// behind the person. One tap where the browser has a prompt; elsewhere, the buttons to press. Closed once, it does
// not come back on this phone.
const STEPS = { ios: ['share', 'add', 'open'], menu: ['menu', 'install'] } as const
// The steps open below the fold, behind the bottom bar: bring them up as they appear.
const bringUp = (steps: HTMLOListElement | null) => { steps?.scrollIntoView({ block: 'center' }) }

export default function InstallApp({ reminds = false }: { reminds?: boolean }) {
  const t = useTranslations('installApp')
  const way = useSyncExternalStore(watchInstall, currentInstallWay, () => null)
  const [open, setOpen] = useState(false)
  if (!way) return null
  return <aside className="ia" aria-labelledby="ia-title">
    <BrandMark size={44} />
    <div className="ia-text">
      <p id="ia-title"><b>{t('title')}</b></p>
      <p>{t('body')}{reminds && way === 'ios' && <> {t('thenRemind')}</>}</p>
    </div>
    <button aria-label={t('hide')} className="ia-close" onClick={hideInstall} type="button"><X size={20} aria-hidden="true" /></button>
    {way === 'prompt'
      ? <button className="gl-btn gl-btn-secondary" onClick={askToInstall} type="button">{t('install')}</button>
      : <>
          <button aria-expanded={open} className="gl-btn gl-btn-secondary" onClick={() => setOpen(shown => !shown)} type="button">{t(open ? 'less' : 'how')}</button>
          {open && <ol ref={bringUp}>{STEPS[way].map(step => <li key={step}>{step === 'share' && <Share className="ia-share" size={20} aria-hidden="true" />}{t(`steps.${step}`)}</li>)}</ol>}
        </>}
  </aside>
}
