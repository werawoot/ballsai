'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Check, HeartHandshake, Link2, ShieldCheck, X } from 'lucide-react'
import '../team-members/team-page.css'
import ConfirmButton from '@/components/ConfirmButton'
import GuardianSteps from '@/components/GuardianSteps'
import { needsGuardianSteps } from '@/lib/guardian-steps'

export type GuardianLink = {
  id: string
  status: 'pending' | 'accepted' | 'declined' | 'revoked'
  requested_at: string
  athleteId?: string | null
  athlete?: { display_name: string; is_public: boolean; progress?: { xp_total: number; current_level: number } | null; badge_count?: number } | null
}

export default function GuardianLinksClient({ isGuardian, links, incoming, joining = null }: { isGuardian: boolean; links: GuardianLink[]; incoming: GuardianLink[]; joining?: string | null }) {
  const [email, setEmail] = useState('')
  const tp = useTranslations('guardianPage')
  const tProgress = useTranslations('guardianProgress')
  const [consent, setConsent] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [myLinks, setMyLinks] = useState(links)
  const [requests, setRequests] = useState(incoming)

  const requestLink = async () => {
    setBusy(true); setMessage(null)
    const response = await fetch('/api/guardian-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteEmail: email, consent }) })
    const result = await response.json().catch(() => null) as { error?: string } | null
    setMessage({ ok: response.ok, text: response.ok ? 'ส่งคำขอแล้ว รอให้นักกีฬาตอบรับในบัญชีของเขา' : (result?.error ?? 'ส่งคำขอไม่สำเร็จ') })
    if (response.ok) { setEmail(''); setConsent(false) }
    setBusy(false)
  }

  const respond = async (id: string, status: 'accepted' | 'declined') => {
    setBusy(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    const result = await response.json().catch(() => null) as { error?: string } | null
    if (response.ok) {
      setRequests(items => items.map(item => item.id === id ? { ...item, status } : item))
      setMessage({ ok: true, text: status === 'accepted' ? 'เชื่อมบัญชีผู้ปกครองแล้ว' : 'ปฏิเสธคำขอแล้ว' })
    } else setMessage({ ok: false, text: result?.error ?? 'อัปเดตคำขอไม่สำเร็จ' })
    setBusy(false)
  }

  const revoke = async (id: string) => {
    setBusy(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'DELETE' })
    const result = await response.json().catch(() => null) as { error?: string } | null
    if (response.ok) {
      setMyLinks(items => items.map(item => item.id === id ? { ...item, status: 'revoked' } : item))
      setMessage({ ok: true, text: 'ยกเลิกการเชื่อมบัญชีแล้ว' })
    } else setMessage({ ok: false, text: result?.error ?? 'ยกเลิกการเชื่อมบัญชีไม่สำเร็จ' })
    setBusy(false)
  }

  const card = (link: GuardianLink, incomingCard = false) => {
    const athlete = link.athlete
    const statusText = link.status === 'accepted' ? 'เชื่อมแล้ว' : link.status === 'pending' ? 'รอตอบรับ' : link.status === 'declined' ? 'ปฏิเสธแล้ว' : 'ยกเลิกแล้ว'
    return <article key={link.id} className="gp-card gp-stack">
      <div className="gp-title-row"><b className="guardian-name">{athlete?.display_name ?? (incomingCard ? 'คำขอจากผู้ปกครอง' : 'นักกีฬา')}</b><span className={`gl-status ${link.status === 'accepted' ? 'is-open' : link.status === 'pending' ? 'is-warn' : 'is-muted'}`}>{statusText}</span></div>
      {link.status === 'accepted' && athlete && <div className="gp-figures">
        <div className="gp-inset gp-figure"><small>{tp('level')}</small><b>{athlete.progress?.current_level ?? 1}</b></div>
        <div className="gp-inset gp-figure"><small>{tp('xp')}</small><b>{athlete.progress?.xp_total?.toLocaleString() ?? 0}</b></div>
        <div className="gp-inset gp-figure"><small>{tp('badges')}</small><b>{athlete.badge_count ?? 0}</b></div>
      </div>}
      {incomingCard && link.status === 'pending' && <div className="gp-actions">
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'accepted')} className="ui-btn ui-btn-primary"><Check size={18} aria-hidden="true" /> รับคำขอ</button>
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'declined')} className="ui-btn ui-btn-ghost is-danger"><X size={18} aria-hidden="true" /> ปฏิเสธ</button>
      </div>}
      {!incomingCard && link.status === 'accepted' && link.athleteId && <Link href={`/guardian/${link.athleteId}/progress`} className="ui-btn guardian-progress">{tProgress('open')}</Link>}
      {!incomingCard && link.status === 'accepted' && <div className="guardian-unlink">
        {/* Two taps: it also turns the child's public profile off when no other guardian is linked (sql/21). */}
        <ConfirmButton label={tp('revoke')} question={tp('revokeQuestion', { name: athlete?.display_name ?? tp('athleteFallback') })} disabled={busy} onConfirm={() => revoke(link.id)} />
      </div>}
    </article>
  }

  return <div className="gp-stack">
    {isGuardian && needsGuardianSteps(myLinks) && <div className="gp-card"><GuardianSteps /></div>}
    {isGuardian && <section className="gp-card">
      <h2 className="gp-title"><HeartHandshake size={20} aria-hidden="true" /> เชื่อมกับนักกีฬา</h2>
      <p className="gp-muted">ใช้เฉพาะอีเมลที่นักกีฬาใช้เข้าสู่ BallDoenSai ผู้ปกครองต้องยืนยันความยินยอมก่อนส่งคำขอ และนักกีฬาจะเป็นผู้ตอบรับ</p>
      <input value={email} onChange={event => setEmail(event.target.value)} type="email" placeholder="อีเมลบัญชีนักกีฬา" aria-label="อีเมลบัญชีนักกีฬา" className="gp-input guardian-email" />
      <label className="gp-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />ฉันเป็นผู้ปกครองหรือผู้มีอำนาจดูแล และยินยอมให้ BallDoenSai แสดงข้อมูลความก้าวหน้าของนักกีฬาบัญชีนี้แก่ฉัน</label>
      <button type="button" disabled={busy || !email || !consent} onClick={requestLink} className="ui-btn ui-btn-primary">{busy ? 'กำลังส่ง...' : 'ส่งคำขอเชื่อมบัญชี'}</button>
      <p className="gp-muted guardian-next">{tp('next')}</p>
    </section>}
    {isGuardian && <section className="gp-stack"><h2 className="gp-title"><Link2 size={18} aria-hidden="true" /> นักกีฬาที่เชื่อมแล้ว</h2>{myLinks.length ? myLinks.map(link => card(link)) : <p className="gp-card gp-muted">ยังไม่มีนักกีฬาที่เชื่อมบัญชี</p>}</section>}
    {requests.length > 0 && <section className="gp-stack"><h2 className="gp-title"><ShieldCheck size={18} aria-hidden="true" /> คำขอผู้ปกครองที่รอการตอบรับ</h2>{requests.map(link => card(link, true))}</section>}
    {requests.some(item => item.status === 'accepted') && <Link href={joining ?? '/training'} className="ui-btn ui-btn-primary">{tp(joining ? 'joinTeam' : 'startTraining')}</Link>}
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
  </div>
}
