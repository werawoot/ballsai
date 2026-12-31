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

export default function GuardianLinksClient({ isGuardian, links, incoming }: { isGuardian: boolean; links: GuardianLink[]; incoming: GuardianLink[] }) {
  const [email, setEmail] = useState('')
  const tp = useTranslations('guardianPage')
  const tProgress = useTranslations('guardianProgress')
  const [consent, setConsent] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [myLinks, setMyLinks] = useState(links)
  const [requests, setRequests] = useState(incoming)

  const requestLink = async () => {
    setBusy(true); setMessage('')
    const response = await fetch('/api/guardian-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteEmail: email, consent }) })
    const result = await response.json().catch(() => null) as { error?: string } | null
    setMessage(response.ok ? 'ส่งคำขอแล้ว รอให้นักกีฬาตอบรับในบัญชีของเขา' : (result?.error ?? 'ส่งคำขอไม่สำเร็จ'))
    if (response.ok) { setEmail(''); setConsent(false) }
    setBusy(false)
  }

  const respond = async (id: string, status: 'accepted' | 'declined') => {
    setBusy(true); setMessage('')
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    const result = await response.json().catch(() => null) as { error?: string } | null
    if (response.ok) {
      setRequests(items => items.map(item => item.id === id ? { ...item, status } : item))
      setMessage(status === 'accepted' ? 'เชื่อมบัญชีผู้ปกครองแล้ว' : 'ปฏิเสธคำขอแล้ว')
    } else setMessage(result?.error ?? 'อัปเดตคำขอไม่สำเร็จ')
    setBusy(false)
  }

  const revoke = async (id: string) => {
    setBusy(true); setMessage('')
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'DELETE' })
    const result = await response.json().catch(() => null) as { error?: string } | null
    if (response.ok) {
      setMyLinks(items => items.map(item => item.id === id ? { ...item, status: 'revoked' } : item))
      setMessage('ยกเลิกการเชื่อมบัญชีแล้ว')
    } else setMessage(result?.error ?? 'ยกเลิกการเชื่อมบัญชีไม่สำเร็จ')
    setBusy(false)
  }

  const card = (link: GuardianLink, incomingCard = false) => {
    const athlete = link.athlete
    const statusText = link.status === 'accepted' ? 'เชื่อมแล้ว' : link.status === 'pending' ? 'รอตอบรับ' : link.status === 'declined' ? 'ปฏิเสธแล้ว' : 'ยกเลิกแล้ว'
    return <article key={link.id} style={{ background: 'var(--ui-card)', border: '1px solid var(--ui-line)', borderRadius: 14, padding: 15 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><div><b style={{ fontSize: 15 }}>{athlete?.display_name ?? (incomingCard ? 'คำขอจากผู้ปกครอง' : 'นักกีฬา')}</b><p style={{ margin: '4px 0 0', color: 'var(--ui-mute)', fontSize: 12 }}>{statusText}</p></div><span style={{ color: link.status === 'accepted' ? '#15803d' : '#a16207', background: link.status === 'accepted' ? 'var(--ui-sunk)' : '#fef3c7', height: 'fit-content', borderRadius: 20, padding: '4px 9px', fontSize: 10, fontWeight: 800 }}>{statusText}</span></div>
      {link.status === 'accepted' && athlete && <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><div style={{ flex: 1, background: 'var(--ui-sunk)', padding: 9, borderRadius: 9 }}><small style={{ color: 'var(--ui-mute)' }}>{tp('level')}</small><b style={{ display: 'block', fontSize: 18 }}>{athlete.progress?.current_level ?? 1}</b></div><div style={{ flex: 1, background: 'var(--ui-sunk)', padding: 9, borderRadius: 9 }}><small style={{ color: 'var(--ui-mute)' }}>{tp('xp')}</small><b style={{ display: 'block', fontSize: 18 }}>{athlete.progress?.xp_total?.toLocaleString() ?? 0}</b></div><div style={{ flex: 1, background: 'var(--ui-sunk)', padding: 9, borderRadius: 9 }}><small style={{ color: 'var(--ui-mute)' }}>{tp('badges')}</small><b style={{ display: 'block', fontSize: 18 }}>{athlete.badge_count ?? 0}</b></div></div>}
      {incomingCard && link.status === 'pending' && <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button disabled={busy} onClick={() => respond(link.id, 'accepted')} style={{ flex: 1, border: 0, background: '#15803d', color: 'white', borderRadius: 9, padding: 10, fontWeight: 800 }}><Check size={15} /> รับคำขอ</button><button disabled={busy} onClick={() => respond(link.id, 'declined')} style={{ flex: 1, border: '1px solid #fecaca', background: 'var(--ui-card)', color: '#b91c1c', borderRadius: 9, padding: 10, fontWeight: 800 }}><X size={15} /> ปฏิเสธ</button></div>}
      {!incomingCard && link.status === 'accepted' && link.athleteId && <Link href={`/guardian/${link.athleteId}/progress`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 12, borderRadius: 9, background: '#101827', color: 'white', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>{tProgress('open')}</Link>}
      {!incomingCard && link.status === 'accepted' && <div className="guardian-unlink">
        {/* Two taps: it also turns the child's public profile off when no other guardian is linked (sql/21). */}
        <ConfirmButton label={tp('revoke')} question={tp('revokeQuestion', { name: athlete?.display_name ?? tp('athleteFallback') })} disabled={busy} onConfirm={() => revoke(link.id)} />
      </div>}
    </article>
  }

  return <div style={{ display: 'grid', gap: 16 }}>
    {isGuardian && needsGuardianSteps(myLinks) && <GuardianSteps tone="dark" />}
    {isGuardian && <section style={{ background: '#101827', color: 'white', borderRadius: 16, padding: 18 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><HeartHandshake size={20} color="#f5c518" /><b>เชื่อมกับนักกีฬา</b></div><p style={{ color: 'rgba(255,255,255,.72)', fontSize: 13, lineHeight: 1.55 }}>ใช้เฉพาะอีเมลที่นักกีฬาใช้เข้าสู่ BallDoenSai ผู้ปกครองต้องยืนยันความยินยอมก่อนส่งคำขอ และนักกีฬาจะเป็นผู้ตอบรับ</p><input value={email} onChange={event => setEmail(event.target.value)} type="email" placeholder="อีเมลบัญชีนักกีฬา" style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.08)', color: 'white', borderRadius: 9 }} /><label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '12px 0', fontSize: 12, lineHeight: 1.45, color: 'rgba(255,255,255,.82)' }}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />ฉันเป็นผู้ปกครองหรือผู้มีอำนาจดูแล และยินยอมให้ BallDoenSai แสดงข้อมูลความก้าวหน้าของนักกีฬาบัญชีนี้แก่ฉัน</label><button disabled={busy || !email || !consent} onClick={requestLink} style={{ width: '100%', border: 0, borderRadius: 12, minHeight: 50, padding: 11, background: '#CC0001', color: 'white', fontWeight: 900, fontSize: 16, opacity: busy || !email || !consent ? .55 : 1 }}>{busy ? 'กำลังส่ง...' : 'ส่งคำขอเชื่อมบัญชี'}</button><p style={{ margin: '10px 0 0', textAlign: 'center', fontSize: 13, lineHeight: 1.5, color: 'rgba(255,255,255,.72)' }}>{tp('next')}</p></section>}
    {isGuardian && <section><h2 style={{ fontSize: 17, marginBottom: 10 }}><Link2 size={18} /> นักกีฬาที่เชื่อมแล้ว</h2><div style={{ display: 'grid', gap: 10 }}>{myLinks.length ? myLinks.map(link => card(link)) : <p style={{ color: 'var(--ui-mute)', fontSize: 13 }}>ยังไม่มีนักกีฬาที่เชื่อมบัญชี</p>}</div></section>}
    {requests.length > 0 && <section><h2 style={{ fontSize: 17, marginBottom: 10 }}><ShieldCheck size={18} /> คำขอผู้ปกครองที่รอการตอบรับ</h2><div style={{ display: 'grid', gap: 10 }}>{requests.map(link => card(link, true))}</div></section>}
    {requests.some(item => item.status === 'accepted') && <Link href="/training" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 12, background: '#101827', color: 'white', fontWeight: 800, fontSize: 15, textDecoration: 'none' }}>{tp('startTraining')}</Link>}
    {message && <p role="status" style={{ margin: 0, padding: 12, borderRadius: 10, background: message.includes('ไม่สำเร็จ') ? 'var(--ui-sunk)' : 'var(--ui-card)', color: message.includes('ไม่สำเร็จ') ? '#b91c1c' : '#166534', fontSize: 13 }}>{message}</p>}
  </div>
}
