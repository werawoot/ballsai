'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { X } from 'lucide-react'
import {
  CANCEL_CONFIRM_MESSAGE,
  canCancelBooking,
  cancelResultFeedback,
  type CancelFeedback,
} from '@/lib/venue-booking-cancel'
import '../venues.css'
import type { VenueBookingHistoryItem, VenueBookingStatus } from '@/lib/venue-booking-history'

const label: Record<VenueBookingStatus, string> = { pending: 'รอตอบรับ', confirmed: 'ยืนยันแล้ว', declined: 'ปฏิเสธ', cancelled: 'ยกเลิก' }

const tone: Record<VenueBookingStatus, string> = { pending: 'is-warn', confirmed: 'is-open', declined: 'is-muted', cancelled: 'is-muted' }

export default function BookingHistoryList({ bookings }: { bookings: VenueBookingHistoryItem[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<CancelFeedback | null>(null)
  const format = (value: string) => new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  const cancel = async (bookingId: string) => {
    if (busy) return
    if (!window.confirm(CANCEL_CONFIRM_MESSAGE)) return
    setBusy(bookingId); setFeedback(null)
    const response = await fetch(`/api/venue-bookings/${bookingId}`, { method: 'DELETE' }).catch(() => null)
    const body = response ? await response.json().catch(() => null) as { error?: string } | null : null
    setBusy(null)
    const result = cancelResultFeedback(response ? { ok: response.ok, status: response.status, error: body?.error } : null)
    setFeedback(result)
    if (result.shouldRefresh) router.refresh()
  }

  return <div className="gp-stack">
    {feedback && <p role="status" aria-live="polite" className={feedback.tone === 'error' ? 'gp-alert' : 'gp-ok'}>{feedback.text}</p>}
    {bookings.map(booking => <article key={booking.id} className="gp-card gp-stack">
      <div>
        <div className="gp-title-row"><h2 className="gp-title">{booking.venueName}</h2><span className={`gl-status ${tone[booking.status]}`}>{label[booking.status]}</span></div>
        <p className="gp-muted">{booking.courtName}{booking.startsAt ? ` · ${format(booking.startsAt)}` : ''}</p>
        <p className="vn-purpose">{booking.purpose}</p>
      </div>
      <div className="gp-actions vn-booking-actions">
        <Link href={`/venues/bookings/${booking.id}`} className="ui-btn ui-btn-ghost ui-btn-sm">รายละเอียด / ประสานงาน / ขอเปลี่ยนการจอง</Link>
        {canCancelBooking(booking.status) && <button
          type="button"
          aria-busy={busy === booking.id}
          disabled={busy !== null}
          onClick={() => void cancel(booking.id)}
          aria-label={`ยกเลิกคำขอจอง ${booking.venueName} ${booking.courtName}`}
          className="ui-btn ui-btn-ghost ui-btn-sm is-danger"
        ><X size={16} aria-hidden="true" /> {busy === booking.id ? 'กำลังยกเลิก...' : 'ยกเลิกคำขอ'}</button>}
      </div>
    </article>)}
  </div>
}
