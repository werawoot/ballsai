'use client'

import { drawSession } from './session-card'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Share2 } from 'lucide-react'
import { tryClock } from '@/lib/training/try'

export default function ShareSession({ seconds, done, total }: { seconds: number; done: number; total: number }) {
  const t = useTranslations('training.try')
  const c = useTranslations('challenge')
  const [portrait, setPortrait] = useState(true)
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    setStatus('')
    try {
      const a = document.createElement('a')
      a.href = await drawSession(seconds, done, total, portrait, t('drillsLabel'), c('source'), c('clock'))
      a.download = portrait ? 'doensai-story.png' : 'doensai-square.png'
      a.click()
    } catch { setStatus(c('error')) }
    finally { setBusy(false) }
  }
  const [status, setStatus] = useState('')
  const text = t('shareText', { time: tryClock(seconds), done, total })
  const url = 'https://doensai.com/training/try'
  async function share() {
    setStatus('')
    try {
      if (navigator.share) await navigator.share({ text, url })
      else {
        await navigator.clipboard.writeText(text + ' ' + url)
        setStatus(t('copied'))
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setStatus(text + ' ' + url)
    }
  }
  return <>
    <div style={{display:'grid',gap:8,marginTop:14,width:'100%',maxWidth:320}}>
      <select aria-label={c('download')} value={portrait ? 'portrait' : 'square'} onChange={e => setPortrait(e.target.value === 'portrait')}
        style={{height:46,borderRadius:14,paddingInline:12,color:'#0b1220',background:'white'}}>
        <option value="portrait">{c('portrait')}</option>
        <option value="square">{c('square')}</option>
      </select>
      <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={download}>{c(busy ? 'saving' : 'download')}</button>
    </div>
    <button type="button" className="ui-btn ui-btn-ghost" style={{ marginTop: 14 }} onClick={share}>
      <Share2 size={18} aria-hidden="true" /> {t('share')}
    </button>
    {status && <p role="status" style={{ overflowWrap: 'anywhere' }}>{status}</p>}
  </>
}
