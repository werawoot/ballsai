'use client'

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { Check, ChevronRight, HeartHandshake, ShieldCheck, X } from 'lucide-react'
import '../team-members/team-page.css'
import ConfirmButton from '@/components/ConfirmButton'
import ConsentChoice from '@/components/ConsentChoice'
import GuardianSteps from '@/components/GuardianSteps'
import { consentOf, type ConsentForm } from '@/lib/consent'
import { needsGuardianSteps } from '@/lib/guardian-steps'
import { openOutside } from '@/lib/in-app-browser'
import { siteUrl } from '@/lib/seo'
import { lineShareUrl } from '@/lib/team-join'
import { useApiErrorText } from '@/lib/use-api-error-text'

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
// `consents`: the words of the three boxes and how each child stands (sql/138); null while no version is on, and then one box asks.
export default function GuardianLinksClient({ isGuardian, links, incoming, joining = null, consents = null, children }: { isGuardian: boolean; links: GuardianLink[]; incoming: GuardianLink[]; joining?: string | null; consents?: ConsentForm | null; children?: ReactNode }) {
  const [email, setEmail] = useState('')
  const tp = useTranslations('guardianPage')
  const tProgress = useTranslations('guardianProgress')
  const tErrors = useTranslations('apiErrors')
  const tc = useTranslations('consent')
  const errorText = useApiErrorText()
  const format = useFormatter()
  const router = useRouter()
  const [consent, setConsent] = useState(false)
  // The two boxes a guardian may leave empty.
  const [extra, setExtra] = useState({ health: false, public: false })
  // A refusal stays where its button is, the form or a card (`at`, its link); what was done is said at the top, which the
  // focus moves to, because the button pressed is gone.
  const [message, setMessage] = useState<{ ok: boolean; text: string; at?: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [reading, startReading] = useTransition()
  const busy = sending || reading
  // The request just sent, shown at once; the page's own read replaces it.
  const [sent, setSent] = useState<string | null>(null)
  const [requests, setRequests] = useState(incoming)
  const top = useRef<HTMLParagraphElement>(null)
  const refused = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    // The bar at the bottom covers what opens just under the button.
    if (message && !message.ok) refused.current?.scrollIntoView({ block: 'center' })
    if (!message?.ok) return
    top.current?.focus({ preventScroll: true })
    top.current?.scrollIntoView({ block: 'center' })
  }, [message])

  const mine: GuardianLink[] = sent && !links.some(link => link.id === sent) ? [{ id: sent, status: 'pending', requested_at: '' }, ...links] : links
  const accepted = mine.filter(link => link.status === 'accepted')
  const waiting = mine.filter(link => link.status === 'pending')
  const earlier = mine.filter(link => link.status === 'declined' || link.status === 'revoked')
  const starting = needsGuardianSteps(mine)
  const reread = () => startReading(() => router.refresh())

  const clear = () => { setConsent(false); setExtra({ health: false, public: false }) }
  const requestLink = async () => {
    setSending(true); setMessage(null)
    const response = await fetch('/api/guardian-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteEmail: email, consent, ...(consents && { version: consents.version, ...extra }) }) }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string; code?: string; linkId?: string } | null
    setSending(false)
    if (!response?.ok) { setMessage({ ok: false, text: errorText(result, 'ส่งคำขอไม่สำเร็จ'), at: 'form' }); if (response?.status === 409) { clear(); reread() } return }
    setMessage({ ok: true, text: tp('sent') })
    setEmail(''); clear(); setSent(result?.linkId ?? null)
    reread()
  }

  const respond = async (id: string, status: 'accepted' | 'declined') => {
    setSending(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string; code?: string } | null
    if (response?.ok) {
      setRequests(items => items.map(item => item.id === id ? { ...item, status } : item))
      setMessage({ ok: true, text: status === 'accepted' ? 'เชื่อมบัญชีผู้ปกครองแล้ว' : 'ปฏิเสธคำขอแล้ว' })
    } else setMessage({ ok: false, text: errorText(result, 'อัปเดตคำขอไม่สำเร็จ'), at: id })
    setSending(false)
  }

  // A request that waits and a link that was accepted end in different words; the server ends only what was asked.
  const end = async (link: GuardianLink) => {
    const request = link.status === 'pending'
    setSending(true); setMessage(null)
    const response = await fetch(`/api/guardian-links/${link.id}${request ? '?waiting=1' : ''}`, { method: 'DELETE' }).catch(() => null)
    const result = await response?.json().catch(() => null) as { error?: string; code?: string } | null
    setSending(false)
    if (!response?.ok) {
      setMessage({ ok: false, text: errorText(result, request ? tErrors('guardianCancelFailed') : 'ยกเลิกการเชื่อมบัญชีไม่สำเร็จ'), at: link.id })
      if (response?.status === 409) reread()
      return
    }
    setMessage({ ok: true, text: request ? tp('cancelled') : 'ยกเลิกการเชื่อมบัญชีแล้ว' })
    setSent(null)
    reread()
  }

  const refusal = (at: string) => message?.at === at && <p ref={refused} role="alert" className="gp-alert">{message.text}</p>

  // `Name`: a card under a heading of its own list is one level lower.
  const card = (link: GuardianLink, Name: 'h2' | 'h3', incomingCard = false) => {
    const athlete = link.athlete
    const progress = athlete?.progress
    const statusText = link.status === 'accepted' ? 'เชื่อมแล้ว' : link.status === 'pending' ? 'รอตอบรับ' : link.status === 'declined' ? 'ปฏิเสธแล้ว' : 'ยกเลิกแล้ว'
    return <article key={link.id} className="gp-card gp-stack">
      <div className="gp-title-row"><Name className="guardian-name">{athlete?.display_name ?? (incomingCard ? 'คำขอจากผู้ปกครอง' : tp('childFallback'))}</Name><span className={`gl-status ${link.status === 'accepted' ? 'is-open' : link.status === 'pending' ? 'is-warn' : 'is-muted'}`}>{statusText}</span></div>
      {incomingCard && link.status === 'pending' && <div className="gp-actions">
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'accepted')} className="ui-btn ui-btn-primary"><Check size={18} aria-hidden="true" /> รับคำขอ</button>
        <button type="button" disabled={busy} onClick={() => respond(link.id, 'declined')} className="ui-btn ui-btn-ghost is-danger"><X size={18} aria-hidden="true" /> ปฏิเสธ</button>
      </div>}
      {!incomingCard && link.status === 'pending' && <>
        <p className="gp-muted">{tp('pendingNext')}</p>
        {/* The child's name is not ours to show before they accept, so two that wait are told apart by the time. */}
        {link.requested_at && <p className="gp-muted">{tp('requestedAt', { when: format.dateTime(new Date(link.requested_at), { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })}</p>}
        <a className="ui-btn tj-line" href={lineShareUrl(tp('pendingShareText', { url: openOutside(`${siteUrl()}/guardian`) }))} target="_blank" rel="noopener noreferrer">{tp('pendingShare')}</a>
        <div className="guardian-unlink">
          <ConfirmButton label={tp('cancelRequest')} question={tp('cancelQuestion')} disabled={busy} onConfirm={() => end(link)} />
        </div>
      </>}
      {!incomingCard && link.status === 'accepted' && <>
        {typeof link.week === 'number' && <p className="guardian-week"><b>{link.week > 0 ? tp('week', { count: link.week }) : tp('weekNone')}</b>{link.week > 0 && <small>{tp('weekSource')}</small>}</p>}
        {/* As recorded, never a made-up start: without a row there is nothing to show (AGENTS.md rule 8). */}
        {progress && <div className="gp-figures">
          <div className="gp-inset gp-figure"><small>{tp('level')}</small><b>{progress.current_level}</b></div>
          <div className="gp-inset gp-figure"><small>{tp('xp')}</small><b>{progress.xp_total.toLocaleString()}</b></div>
          <div className="gp-inset gp-figure"><small>{tp('badges')}</small><b>{athlete?.badge_count ?? 0}</b></div>
        </div>}
        {link.athleteId && <Link href={`/guardian/${link.athleteId}/progress`} className="ui-btn ui-btn-primary">{tProgress('open')}<ChevronRight size={18} aria-hidden="true" /></Link>}
        {/* From 20 both are the athlete's own, so there is nothing to choose here. */}
        {consents && link.athleteId && consents.people[link.athleteId] && !consentOf(consents, link.athleteId).adult && <details className="gp-inset gp-fold">
          <summary><span><b>{tc('title')}</b> <small>{tc('count', { count: (['health', 'public'] as const).filter(purpose => consentOf(consents, link.athleteId!)[purpose]).length })}</small></span></summary>
          <div className="gp-stack">
            <p className="gp-muted">{tc('sub')}</p>
            {(['health', 'public'] as const).map(purpose => <ConsentChoice key={purpose} athleteId={link.athleteId!} purpose={purpose} text={consents.texts[purpose]} version={consents.version} given={consentOf(consents, link.athleteId!)[purpose]} />)}
          </div>
        </details>}
        <div className="guardian-unlink">
          {/* Two taps: it also turns the child's public profile off when no other guardian is linked (sql/136). */}
          <ConfirmButton label={tp('revoke')} question={tp(!consents ? 'revokeQuestion' : link.athleteId && consentOf(consents, link.athleteId).adult ? 'revokeQuestionAdult' : 'revokeQuestionConsents', { name: athlete?.display_name ?? tp('childFallback') })} disabled={busy} onConfirm={() => end(link)} />
        </div>
      </>}
      {refusal(link.id)}
    </article>
  }

  const form = <>
    <p className="gp-muted">ใช้เฉพาะอีเมลที่นักกีฬาใช้เข้าสู่ BallDoenSai ผู้ปกครองต้องยืนยันความยินยอมก่อนส่งคำขอ และนักกีฬาจะเป็นผู้ตอบรับ</p>
    <input value={email} onChange={event => setEmail(event.target.value)} type="email" placeholder="อีเมลบัญชีนักกีฬา" aria-label="อีเมลบัญชีนักกีฬา" className="gp-input guardian-email" />
    {consents && (['training', 'health', 'public'] as const).map(purpose => <label key={purpose} className="gp-check consent-box">
      <input type="checkbox" checked={purpose === 'training' ? consent : extra[purpose]} onChange={event => purpose === 'training' ? setConsent(event.target.checked) : setExtra(current => ({ ...current, [purpose]: event.target.checked }))} />
      <span><b>{consents.texts[purpose].title}</b><small>{tc(purpose === 'training' ? 'required' : 'optional')}</small>{consents.texts[purpose].body}</span>
    </label>)}
    {!consents && <label className="gp-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />ฉันเป็นผู้ปกครองหรือผู้มีอำนาจดูแล และยินยอมให้ BallDoenSai แสดงข้อมูลความก้าวหน้าของนักกีฬาบัญชีนี้แก่ฉัน</label>}
    <button type="button" disabled={busy || !email || !consent} onClick={requestLink} className="ui-btn ui-btn-primary">{sending ? 'กำลังส่ง...' : 'ส่งคำขอเชื่อมบัญชี'}</button>
    {refusal('form')}
    <p className="gp-muted guardian-next">{tp('next')}</p>
  </>

  return <div className="gp-stack">
    {message?.ok && <p ref={top} tabIndex={-1} role="status" className="gp-ok">{message.text}</p>}
    {requests.length > 0 && <section className="gp-stack"><h2 className="gp-title"><ShieldCheck size={18} aria-hidden="true" /> คำขอผู้ปกครองที่รอการตอบรับ</h2>{requests.map(link => card(link, 'h3', true))}</section>}
    {requests.some(item => item.status === 'accepted') && <Link href={joining ?? '/training'} className="ui-btn ui-btn-primary">{tp(joining ? 'joinTeam' : 'startTraining')}</Link>}
    {isGuardian && [...accepted, ...waiting].map(link => card(link, 'h2'))}
    {children}
    {isGuardian && starting && <>
      <div className="gp-card"><GuardianSteps /></div>
      <section className="gp-card"><h2 className="gp-title"><HeartHandshake size={20} aria-hidden="true" /> เชื่อมกับนักกีฬา</h2>{form}</section>
    </>}
    {isGuardian && !starting && <details className="gp-card gp-fold"><summary><h2 className="gp-title"><HeartHandshake size={18} aria-hidden="true" /> {tp('linkAnother')}</h2></summary>{form}</details>}
    {isGuardian && earlier.length > 0 && <section className="gp-stack"><h2 className="gp-title">{tp('earlier')}</h2>{earlier.map(link => card(link, 'h3'))}</section>}
  </div>
}
