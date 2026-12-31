'use client'

import { Check, Copy, Lock, Share2 } from 'lucide-react'
import { useState } from 'react'
import { track } from '@vercel/analytics'
import { useTranslations } from 'next-intl'

const pill = { display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: 999, color: '#0B1220', padding: '0 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer' } as const

export default function PublicProfileShare({ profilePath, isPublic }: { profilePath: string; isPublic: boolean }) {
  const t = useTranslations('profileShare')
  const [message, setMessage] = useState('')
  // Tracked separately so the tick does not depend on the wording of the message.
  const [copied, setCopied] = useState(false)
  const url = typeof window === 'undefined' ? profilePath : `${window.location.origin}${profilePath}`

  const share = async () => {
    if (!isPublic) return setMessage(t('needPublic'))
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My DOENSAI Athlete Profile', text: t('shareText'), url })
        track('athlete_profile_shared', { method: 'native_share' })
        setCopied(false)
        setMessage(t('shareOpened'))
      } else {
        await navigator.clipboard.writeText(url)
        track('athlete_profile_shared', { method: 'clipboard_fallback' })
        setCopied(true)
        setMessage(t('copied'))
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage(t('shareFailed'))
    }
  }

  const copy = async () => {
    if (!isPublic) return setMessage(t('needPublic'))
    try {
      await navigator.clipboard.writeText(url)
      track('athlete_profile_link_copied')
      setCopied(true)
      setMessage(t('copied'))
    } catch { setCopied(false); setMessage(t('copyFailed')) }
  }

  return <section style={{ background: '#E8F9EE', borderRadius: 16, color: '#0F172A', padding: 18, marginBottom: 20 }}>
    <span style={{ color: '#0B6B36', fontSize: 13, fontWeight: 700 }}>SHARE YOUR STORY</span>
    <b style={{ display: 'block', color: '#0B1220', fontSize: 17, marginTop: 2 }}>{t('title')}</b>
    <p style={{ color: '#475569', fontSize: 14, lineHeight: 1.55, margin: '4px 0 0' }}>{isPublic ? t('publicNote') : t('privateNote')}</p>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
      <button type="button" onClick={share} style={{ ...pill, border: 0, background: '#16E06E' }}>{isPublic ? <Share2 size={16} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}{isPublic ? t('share') : t('cannotShare')}</button>
      <button type="button" onClick={copy} style={{ ...pill, border: '1.5px solid #94A3B8', background: '#fff' }}>{copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {t('copy')}</button>
    </div>
    {message && <small role="status" style={{ display: 'block', color: '#334155', fontSize: 13, fontWeight: 600, marginTop: 9 }}>{message}</small>}
  </section>
}
