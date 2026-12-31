'use client'
import { useTranslations } from 'next-intl'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CalendarCheck2, CalendarDays, Send } from 'lucide-react'
import { bookingRequestView } from '@/lib/venue-booking-request'
import { formatVenueBookingDateTime, formatVenueBookingTime } from '@/lib/venue-booking-time'
import { VENUE_PENDING_COPY, pendingButton, shouldStartAction } from '@/lib/pending-action'

export type AvailableSlot = { id: string; starts_at: string; ends_at: string; price_baht: number; venue_courts: { name: string; sport: string } | null }

export default function BookingRequestClient({ slots }: { slots: AvailableSlot[] }) {
  const tl = useTranslations('labels')
  const router = useRouter()
  const [selected, setSelected] = useState(slots[0]?.id ?? '')
  const [purpose, setPurpose] = useState('ซ้อมทีม')
  const [note, setNote] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const view = bookingRequestView({ submitted, selected, slots })
  const send = pendingButton({
    pending,
    key: 'booking',
    ...VENUE_PENDING_COPY.booking,
    disabled: !view.canSubmit || !view.selected || !purpose.trim(),
  })
  const submit = async () => {
    if (!shouldStartAction(pending) || !view.canSubmit || !view.selected || !purpose.trim()) return
    setPending('booking'); setFeedback(null)
    const response = await fetch('/api/venue-bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slotId: view.selected, purpose, note }) }).catch(() => null)
    const result = response ? await response.json().catch(() => null) as { error?: string } | null : null
    setPending(null)
    if (response?.status === 401) { router.push(`${'/login?next='}${encodeURIComponent('/venues/bookings')}`); return }
    if (!response || !response.ok) {
      setFeedback({ tone: 'error', text: result?.error ?? 'ส่งคำขอไม่สำเร็จ' })
      // A 409 means the slot list is stale; refresh so the taken slot disappears.
      if (response?.status === 409) router.refresh()
      return
    }
    setFeedback({ tone: 'success', text: 'ส่งคำขอแล้ว รอเจ้าของสนามยืนยัน' })
    setNote('')
    // Lock the form behind a confirmation. The slot is reserved now, so re-sending it
    // would only fail, and refresh() alone would leave a stale id selected.
    setSubmitted(true)
    router.refresh()
  }

  // bookingRequestView re-resolves the selection from the refreshed slots, so this
  // only has to leave the confirmation.
  const startAnother = () => {
    setSubmitted(false)
    setFeedback(null)
  }

  if (view.mode === 'success') return <section className="gp-card gp-stack">
    <div><h2 className="gp-title"><CalendarCheck2 size={22} aria-hidden="true" /> ส่งคำขอจองแล้ว</h2><p role="status" aria-live="polite" className="gp-muted">รอเจ้าของสนามยืนยัน คุณจะเห็นสถานะล่าสุดได้ในหน้าคำขอของฉัน</p></div>
    <Link href="/venues/bookings" className="ui-btn ui-btn-primary"><CalendarDays size={18} aria-hidden="true" /> ดูคำขอของฉัน</Link>
    {slots.length > 0 && <button type="button" onClick={startAnother} className="ui-btn ui-btn-ghost">ขอจองช่วงเวลาอื่นอีก</button>}
  </section>

  if (view.mode === 'empty') return <p className="gp-card gp-muted">ยังไม่มีช่วงเวลาว่างที่เปิดให้ขอจอง</p>
  return <section className="gp-card">
    <p className="ui-eyebrow">{tl('bookingRequest.eyebrow')}</p>
    <h2 className="gp-title"><CalendarDays size={20} aria-hidden="true" /> ส่งคำขอจอง</h2>
    <p className="gp-note">{tl('bookingRequest.paymentNote')}</p>
    <div role="radiogroup" aria-label="เลือกช่วงเวลาที่ต้องการจอง" className="vn-slots">{slots.map(slot => <label key={slot.id} className={view.selected === slot.id ? 'is-on' : undefined}>
      <input checked={view.selected === slot.id} onChange={() => setSelected(slot.id)} type="radio" name="slot" />
      <span><b>{slot.venue_courts?.name ?? 'พื้นที่เล่น'} · {slot.venue_courts?.sport === 'futsal' ? 'ฟุตซอล' : 'ฟุตบอล'}</b><small>{formatVenueBookingDateTime(slot.starts_at)} – {formatVenueBookingTime(slot.ends_at)}</small></span>
      <b>฿{slot.price_baht.toLocaleString()}</b>
    </label>)}</div>
    <label className="gp-field"><span>วัตถุประสงค์</span><input value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="เช่น ซ้อมทีม U16" className="gp-input" /></label>
    <label className="gp-field"><span>หมายเหตุ (ถ้ามี)</span><textarea value={note} onChange={event => setNote(event.target.value)} rows={2} className="gp-input" /></label>
    {feedback && <p role="status" aria-live="polite" className={feedback.tone === 'error' ? 'gp-alert' : 'gp-ok'}>{feedback.text}</p>}
    <button type="button" aria-busy={send['aria-busy']} disabled={send.disabled} onClick={submit} className="ui-btn ui-btn-primary vn-send" style={{ cursor: send.disabled ? 'not-allowed' : 'pointer' }}><Send size={18} aria-hidden="true" /> {send.label}</button>
  </section>
}
