'use client'

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Check, ChevronRight, HeartHandshake, ShieldCheck, X } from 'lucide-react'
import '../team-members/team-page.css'
import ConfirmButton from '@/components/ConfirmButton'
import GuardianSteps from '@/components/GuardianSteps'
import { needsGuardianSteps } from '@/lib/guardian-steps'
import { openOutside } from '@/lib/in-app-browser'
import { siteUrl } from '@/lib/seo'
import { lineShareUrl } from '@/lib/team-join'

export type GuardianLink = {
  id: string
  status: 'pending' | 'accepted' | 'declined' | 'revoked'
  requested_at: string
  athleteId?: string | null
  athlete?: { display_name: string; is_public: boolean; progress?: { xp_total: number; current_level: number } | null; badge_count?: number } | null
  /** Sessions the child recorded in the last seven days; null or missing when it could not be read. */
  week?: number | null
}

// Once a child is linked or asked, the page is about them (owner, 1 Jan 2027): their cards, then `children` (the team's
// news and schedule), and the form to link another one folded at the end. Before that, the form is the page.
export default function GuardianLinksClient({ isGuardian, links, incoming, joining = null, children }: { isGuardian: boolean; links: GuardianLink[]; incoming: GuardianLink[]; joining?: string | null; children?: ReactNode }) {
  const [email, setEmail] = useState('')
  const tp = useTranslations('guardianPage')
  const tProgress = useTranslations('guardianProgress')
  const router = useRouter()
  const [consent, setConsent] = useState(false)
  // A refusal stays by the form's button; what was done is said at the top, where its card is.
  const [message, setMessage] = useState<{ ok: boolean; text: string; byForm?: boolean } | null>(null)
  const [sending, setSending] = useState(false)
  const [reading, startReading] = useTransition()
  const busy = sending || reading
  // The request just sent, shown at once; the page's own read replaces it.
  const [sent, setSent] = useState<string | null>(null)
  const [requests, setRequests] = useState(incoming)
  const top = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (message && !message.byForm) top.current?.scrollIntoView({ block: 'center' }) }, [message])

  const mine: GuardianLink[] = sent && !links.some(link => link.id === sent) ? [{ id: sent, status: 'pending', requested_at: '' }, ...links] : links
  const accepted = mine.filter(link => link.status === 'accepted')
  const waiting = mine.filter(link => link.status === 'pending')
  const earlier = mine.filter(link => link.status === 'declined' || link.status === 'revoked')
  const starting = needsGuardianSteps(mine)
  const reread = () => startReading(() => router.refresh())

  const requestLink = async () => {
    setSending(true); setMessage(null)
    const response = await fetch('/api/guardian-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteEmail: email, consent }) }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string; linkId?: string } | null
    setSending(false)
    if (!response?.ok) { setMessage({ ok: false, text: result?.error ?? 'ส่งคำขอไม่สำเร็จ', byForm: true }); return }
    setMessage({ ok: true, text: 'ส่งคำขอแล้ว' })
    setEmail(''); setConsent(false); setSent(result?.linkId ?? null)
    reread()
  }

  const respond = async (id: string, status: 'accepted' | 'declined') => {
    setSending(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string } | null
    if (response?.ok) {
      setRequests(items => items.map(item => item.id === id ? { ...item, status } : item))
      setMessage({ ok: true, text: status === 'accepted' ? 'เชื่อมบัญชีผู้ปกครองแล้ว' : 'ปฏิเสธคำขอแล้ว' })
    } else setMessage({ ok: false, text: result?.error ?? 'อัปเดตคำขอไม่สำเร็จ' })
    setSending(false)
  }

  const revoke = async (id: string) => {
    setSending(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'DELETE' }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string } | null
    setSending(false)
    if (!response?.ok) { setMessage({ ok: false, text: result?.error ?? 'ยกเลิกการเชื่อมบัญชีไม่สำเร็จ' }); return }
    setMessage({ ok: true, text: 'ยกเลิกการเชื่อมบัญชีแล้ว' })
    reread()
  }

  const card = (link: GuardianLink, incomingCard = false) => {
    const athlete = link.athlete
    const progress = athlete?.progress
    const statusText = link.status === 'accepted' ? 'เชื่อมแล้ว' : link.status === 'pending' ? 'รอตอบรับ' : link.status === 'declined' ? 'ปฏิเสธแล้ว' : 'ยกเลิกแล้ว'
    return <article key={link.id} className="gp-card gp-stack">
      <div className="gp-title-row"><b className="guardian-name">{athlete?.display_name ?? (incomingCard ? 'คำขอจากผู้ปกครอง' : tp('childFallback'))}</b><span className={`gl-status ${link.status === 'accepted' ? 'is-open' : link.status === 'pending' ? 'is-warn' : 'is-muted'}`}>{statusText}</span></div>
      {incomingCard && link.status === 'pending' && <div className="gp-actions">
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'accepted')} className="ui-btn ui-btn-primary"><Check size={18} aria-hidden="true" /> รับคำขอ</button>
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'declined')} className="ui-btn ui-btn-ghost is-danger"><X size={18} aria-hidden="true" /> ปฏิเสธ</button>
      </div>}
      {!incomingCard && link.status === 'pending' && <>
        <p className="gp-muted">{tp('pendingNext')}</p>
        <a className="ui-btn tj-line" href={lineShareUrl(tp('pendingShareText', { url: openOutside(`${siteUrl()}/guardian`) }))} target="_blank" rel="noopener noreferrer">{tp('pendingShare')}</a>
      </>}
      {!incomingCard && link.status === 'accepted' && <>
        {typeof link.week === 'number' && <p className="guardian-week"><b>{link.week > 0 ? tp('week', { count: link.week }) : tp('weekNone')}</b>{link.week > 0 && <small>{tp('weekSource')}</small>}</p>}
        {/* From verified matches only: a level nobody has earned yet is not shown (AGENTS.md rule 8). */}
        {progress && <div className="gp-figures">
          <div className="gp-inset gp-figure"><small>{tp('level')}</small><b>{progress.current_level}</b></div>
          <div className="gp-inset gp-figure"><small>{tp('xp')}</small><b>{progress.xp_total.toLocaleString()}</b></div>
          <div className="gp-inset gp-figure"><small>{tp('badges')}</small><b>{athlete?.badge_count ?? 0}</b></div>
        </div>}
        {link.athleteId && <Link href={`/guardian/${link.athleteId}/progress`} className="ui-btn ui-btn-primary">{tProgress('open')}<ChevronRight size={18} aria-hidden="true" /></Link>}
        <div className="guardian-unlink">
          {/* Two taps: it also turns the child's public profile off when no other guardian is linked (sql/21). */}
          <ConfirmButton label={tp('revoke')} question={tp('revokeQuestion', { name: athlete?.display_name ?? tp('childFallback') })} disabled={busy} onConfirm={() => revoke(link.id)} />
        </div>
      </>}
    </article>
  }

  const form = <>
    <p className="gp-muted">ใช้เฉพาะอีเมลที่นักกีฬาใช้เข้าสู่ BallDoenSai ผู้ปกครองต้องยืนยันความยินยอมก่อนส่งคำขอ และนักกีฬาจะเป็นผู้ตอบรับ</p>
    <input value={email} onChange={event => setEmail(event.target.value)} type="email" placeholder="อีเมลบัญชีนักกีฬา" aria-label="อีเมลบัญชีนักกีฬา" className="gp-input guardian-email" />
    <label className="gp-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />ฉันเป็นผู้ปกครองหรือผู้มีอำนาจดูแล และยินยอมให้ BallDoenSai แสดงข้อมูลความก้าวหน้าของนักกีฬาบัญชีนี้แก่ฉัน</label>
    <button type="button" disabled={busy || !email || !consent} onClick={requestLink} className="ui-btn ui-btn-primary">{sending ? 'กำลังส่ง...' : 'ส่งคำขอเชื่อมบัญชี'}</button>
    {message?.byForm && <p role="alert" className="gp-alert guardian-next">{message.text}</p>}
    <p className="gp-muted guardian-next">{tp('next')}</p>
  </>

  return <div className="gp-stack">
    {message && !message.byForm && <p ref={top} role={message.ok ? 'status' : 'alert'} className={message.ok ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
    {requests.length > 0 && <section className="gp-stack"><h2 className="gp-title"><ShieldCheck size={18} aria-hidden="true" /> คำขอผู้ปกครองที่รอการตอบรับ</h2>{requests.map(link => card(link, true))}</section>}
    {requests.some(item => item.status === 'accepted') && <Link href={joining ?? '/training'} className="ui-btn ui-btn-primary">{tp(joining ? 'joinTeam' : 'startTraining')}</Link>}
    {isGuardian && [...accepted, ...waiting].map(link => card(link))}
    {children}
    {isGuardian && starting && <>
      <div className="gp-card"><GuardianSteps /></div>
      <section className="gp-card"><h2 className="gp-title"><HeartHandshake size={20} aria-hidden="true" /> เชื่อมกับนักกีฬา</h2>{form}</section>
    </>}
    {isGuardian && !starting && <details className="gp-card gp-fold"><summary><HeartHandshake size={18} aria-hidden="true" /> {tp('linkAnother')}</summary>{form}</details>}
    {isGuardian && earlier.length > 0 && <section className="gp-stack"><h2 className="gp-title">{tp('earlier')}</h2>{earlier.map(link => card(link))}</section>}
  </div>
}
