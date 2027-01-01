'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Copy, QrCode, RefreshCw, Send } from 'lucide-react'
import ConfirmButton from '@/components/ConfirmButton'
import { useApiErrorText } from '@/lib/use-api-error-text'
import { openOutside } from '@/lib/in-app-browser'
import { lineShareUrl, postTeamJoin } from '@/lib/team-join'

// The head coach's join link for an own team (ADR-011): send it to LINE, the main button (owner, 1 Jan 2027),
// copy it, or show a QR code to scan at the field. Folded: a new link, which stops the old one at once, and closing.
// `url` is null before sql/83, when the panel says the feature is not on yet.
export default function JoinLinkPanel({ teamId, teamName, url, open }: { teamId: string; teamName: string; url: string | null; open: boolean }) {
  const t = useTranslations('teamJoin')
  const errorText = useApiErrorText()
  const router = useRouter()
  const [qr, setQr] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const settings = useRef<HTMLDetailsElement>(null)
  if (!url) return <p className="tp-note">{t('notReady')}</p>

  const copy = async () => {
    const done = await navigator.clipboard?.writeText(url).then(() => true, () => false)
    // The way out is holding the link itself, so it has to be on the screen.
    if (!done && settings.current) settings.current.open = true
    setMessage(done ? { tone: 'ok', text: t('copied') } : { tone: 'error', text: t('copyFailed') })
  }
  const showQr = async () => {
    if (qr) { setQr(null); return }
    const { toDataURL } = await import('qrcode')
    setQr(await toDataURL(url, { margin: 1, width: 240 }))
  }
  const update = async (action: 'rotate' | 'open', extra: Record<string, unknown> = {}) => {
    if (busy) return
    setBusy(true); setMessage(null); setQr(null)
    const result = await postTeamJoin(action, { teamId, ...extra })
    setBusy(false)
    if (!result.ok) { setMessage({ tone: 'error', text: errorText(result.body, t('updateFailed')) }); return }
    setMessage({ tone: 'ok', text: action === 'rotate' ? t('rotated') : extra.open ? t('opened') : t('closed') })
    router.refresh()
  }

  return <div className="ui-card tj-card">
    <p className="tp-note">{t('linkIntro')}</p>
    {/* A closed link is not sent to anybody: taking requests again comes first. */}
    {open ? <>
      <a className="ui-btn tj-line" href={lineShareUrl(t('shareText', { team: teamName, url: openOutside(url) }))} target="_blank" rel="noopener noreferrer"><Send size={18} aria-hidden="true" />{t('line')}</a>
      <div className="tj-actions">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={copy}><Copy size={15} aria-hidden="true" />{t('copy')}</button>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" aria-expanded={Boolean(qr)} onClick={showQr}><QrCode size={15} aria-hidden="true" />{qr ? t('hideQr') : t('qr')}</button>
      </div>
      {/* A data: URL made in the browser; there is nothing for next/image to optimise. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr && <figure className="tj-qr"><img src={qr} alt={t('qrAlt', { team: teamName })} width={240} height={240} /><figcaption className="tp-note">{t('qrHint')}</figcaption></figure>}
    </> : <>
      <p className="tp-alert" role="status">{t('closedNote')}</p>
      <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => update('open', { open: true })}>{t('open')}</button>
    </>}
    {message && <p className={message.tone === 'ok' ? 'tp-ok' : 'tp-alert'} role={message.tone === 'ok' ? 'status' : 'alert'}>{message.text}</p>}
    <details ref={settings} className="tp-rest tj-manage"><summary>{t('manage')}</summary>
      <input className="tj-url" readOnly value={url} aria-label={t('linkLabel')} onFocus={event => event.currentTarget.select()} />
      <div className="tj-actions">
        <ConfirmButton label={t('rotate')} icon={<RefreshCw size={14} aria-hidden="true" />} question={t('rotateQuestion')} disabled={busy} onConfirm={() => update('rotate')} />
        {open && <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={busy} onClick={() => update('open', { open: false })}>{t('close')}</button>}
      </div>
    </details>
  </div>
}
