'use client'

import { drawSession } from './session-card'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Share2 } from 'lucide-react'
import { tryClock } from '@/lib/training/try'
import { openOutside } from '@/lib/in-app-browser'

export default function ShareSession({ seconds, done, total, oneSet = false }: { seconds: number; done: number; total: number; oneSet?: boolean }) {
  const t = useTranslations('training.try')
  const c = useTranslations('challenge')
  const [portrait, setPortrait] = useState(true)
  const [busy, setBusy] = useState(false)
  const filename = portrait ? 'doensai-story.png' : 'doensai-square.png'
  // One set of each drill (the first try, the short session) is said on the card, never passed off as the full drills.
  const label = t(oneSet ? 'oneSetLabel' : 'drillsLabel')
  const source = c('source')
  const clock = c('clock')
  const [card, setCard] = useState<File | null>(null)
  // Prepare before the tap so the native share sheet keeps transient user activation.
  useEffect(() => {
    if (!navigator.canShare || !navigator.share) return
    let cancelled = false
    drawSession(seconds, done, total, portrait, label, source, clock)
      .then(uri => {
        const bytes = Uint8Array.from(atob(uri.split(',')[1]), char => char.charCodeAt(0))
        const file = new File([bytes], filename, { type: 'image/png' })
        if (!cancelled && navigator.canShare({ files: [file] })) setCard(file)
      }).catch(() => { /* Keep link sharing and the manual download available. */ })
    return () => { cancelled = true }
  }, [seconds, done, total, portrait, label, source, clock, filename])

  async function download() {
    setBusy(true)
    setStatus('')
    try {
      const a = document.createElement('a')
      a.href = await drawSession(seconds, done, total, portrait, label, c('source'), c('clock'))
      a.download = filename
      a.click()
    } catch { setStatus(c('error')) }
    finally { setBusy(false) }
  }
  const [status, setStatus] = useState('')
  const text = t(oneSet ? 'shareTextOneSet' : 'shareText', { time: tryClock(seconds), done, total })
  // Most links here travel through LINE: opened outside it, a friend can sign up with Google.
  const url = openOutside('https://doensai.com/training/try')
  async function share() {
    setStatus('')
    try {
      if (card) await navigator.share({ files: [card] })
      else if (navigator.share) await navigator.share({ text, url })
      else {
        await navigator.clipboard.writeText(text + ' ' + url)
        setStatus(t('copied'))
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setStatus(card ? c('shareFailed') : text + ' ' + url)
    }
  }
  return <>
    <div style={{display:'grid',gap:8,marginTop:14,width:'100%',maxWidth:320}}>
      <select aria-label={c('download')} value={portrait ? 'portrait' : 'square'} onChange={e => { setCard(null); setStatus(''); setPortrait(e.target.value === 'portrait') }}
        style={{height:46,borderRadius:14,paddingInline:12,color:'#0b1220',background:'white'}}>
        <option value="portrait">{c('portrait')}</option>
        <option value="square">{c('square')}</option>
      </select>
      <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={download}>{c(busy ? 'saving' : 'download')}</button>
    </div>
    <button type="button" className="ui-btn ui-btn-ghost" style={{ marginTop: 14 }} onClick={share}>
      <Share2 size={18} aria-hidden="true" /> {card ? c('shareImage') : c('shareLink')}
    </button>
    {status && <p role="status" style={{ overflowWrap: 'anywhere' }}>{status}</p>}
  </>
}
