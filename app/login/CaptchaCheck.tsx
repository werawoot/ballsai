'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import TurnstileWidget from '@/components/TurnstileWidget'
import type { CaptchaTrouble } from '@/lib/captcha'

// The not-a-bot box, and what to do when it does not pass. Cloudflare's own words are few ("cannot connect to the
// website") and the button under it stays grey, so a person had no way on (owner, 27 Dec 2026). `google`: whether
// Google's button, which does not need the box, is on the same screen.
export function CaptchaCheck({ siteKey, language, google, onToken, resetSignal }: {
  siteKey: string
  language: string
  google: boolean
  onToken: (token: string | null) => void
  resetSignal: number
}) {
  const t = useTranslations('loginOtp')
  const [failure, setFailure] = useState<{ trouble: CaptchaTrouble; code?: string } | null>(null)
  const [tries, setTries] = useState(0)

  return (
    <>
      <TurnstileWidget key={tries} label={t('captchaLabel')} language={language} onToken={token => { if (token) setFailure(null); onToken(token) }} onTrouble={(trouble, code) => setFailure({ trouble, code })} resetSignal={resetSignal} siteKey={siteKey} />
      <div className="lg-trouble" role="alert">
        {failure && <>
          <p>{t(`captchaTrouble.${failure.trouble}`)}</p>
          {google && <p>{t('captchaTrouble.google')}</p>}
          {(failure.trouble === 'blocked' || failure.trouble === 'check') && <button className="ui-btn ui-btn-white" onClick={() => { setFailure(null); setTries(count => count + 1) }} type="button">{t('captchaTrouble.again')}</button>}
          {failure.code && <small>{t('captchaTrouble.code', { code: failure.code })}</small>}
        </>}
      </div>
    </>
  )
}
