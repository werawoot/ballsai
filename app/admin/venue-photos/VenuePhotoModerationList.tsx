'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { Eye, EyeOff, ImageOff, Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { VENUE_PENDING_COPY, pendingButton, shouldStartAction } from '@/lib/pending-action'

export type VenuePhotoModerationItem = {
  id: string
  venueId: string
  venueName: string
  province: string
  caption: string
  isCover: boolean
  status: 'pending' | 'visible' | 'hidden'
  createdAt: string
}

type Preview = { state: 'loading' } | { state: 'ready'; url: string } | { state: 'error' }

function statusCopy(status: VenuePhotoModerationItem['status']) {
  if (status === 'visible') return { label: 'เผยแพร่แล้ว', tone: 'ag-is-green' }
  if (status === 'hidden') return { label: 'ถูกซ่อน', tone: 'ag-is-red' }
  return { label: 'รอตรวจสอบ', tone: 'ag-is-amber' }
}

export default function VenuePhotoModerationList({ items }: { items: VenuePhotoModerationItem[] }) {
  const router = useRouter()
  const [pending, setPending] = useState<string | null>(null)
  const [previews, setPreviews] = useState<Record<string, Preview>>({})
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    for (const item of items) {
      if (previews[item.id]) continue
      void fetch(`/api/venues/${item.venueId}/photos/${item.id}/preview`)
        .then(response => response.ok ? response.json() as Promise<{ url?: string }> : null)
        .then(data => setPreviews(current => ({ ...current, [item.id]: data?.url ? { state: 'ready', url: data.url } : { state: 'error' } })))
        .catch(() => setPreviews(current => ({ ...current, [item.id]: { state: 'error' } })))
    }
  }, [items, previews])

  const moderate = async (item: VenuePhotoModerationItem, status: 'visible' | 'hidden') => {
    // disabled locks the button on render; this refuses a press that arrives first.
    if (!shouldStartAction(pending)) return
    setPending(item.id); setFeedback(null)
    const response = await fetch(`/api/admin/venue-photos/${item.id}/moderate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null)
    const body = response ? await response.json().catch(() => null) as { error?: string } | null : null
    setPending(null)
    if (!response?.ok) { setFeedback({ ok: false, text: body?.error ?? 'เปลี่ยนสถานะรูปไม่สำเร็จ' }); return }
    setFeedback({ ok: true, text: status === 'visible' ? 'อนุมัติรูปแล้ว' : 'ซ่อนรูปแล้ว' })
    router.refresh()
  }

  if (!items.length) return <p className="ag-empty">ไม่มีรูปในคิวนี้</p>

  return <div className="ag-items">
    {/* An error used to show in the success green (review, 3 Dec 2026). */}
    {feedback && <p role="status" aria-live="polite" className={`ag-msg ${feedback.ok ? 'is-ok' : 'is-error'}`}>{feedback.text}</p>}
    {items.map(item => {
      const copy = statusCopy(item.status)
      const preview = previews[item.id]
      const nextStatus = item.status === 'visible' ? 'hidden' : 'visible'
      // The pending label has to say which way the photo is moving, so approve and hide
      // read differently while the request is in flight.
      const action = pendingButton({
        pending,
        key: item.id,
        ...(nextStatus === 'visible' ? VENUE_PENDING_COPY.approve : VENUE_PENDING_COPY.hide),
      })
      return <article key={item.id} className="ag-item ag-item-row">
        <div className="ag-thumb">
          {preview?.state === 'ready'
            ? <Image src={preview.url} alt={`รูปสนาม ${item.venueName}`} fill sizes="118px" unoptimized />
            : preview?.state === 'error'
              ? <ImageOff aria-label="เปิดดูรูปไม่สำเร็จ" className="ag-failed" size={22} />
              : <Loader2 aria-label="กำลังโหลดรูป" size={22} />}
        </div>
        <div className="ag-item-body">
          <div className="ag-chips">
            <b>{item.venueName}</b>
            <span className={`ag-chip ${copy.tone}`}>{copy.label}</span>
            {item.isCover && <span className="ag-chip ag-is-amber">รูปปก</span>}
          </div>
          <p>{item.province} · ส่งเมื่อ {new Date(item.createdAt).toLocaleDateString('th-TH')}</p>
          {item.caption && <p className="ag-caption">{item.caption}</p>}
        </div>
        <button type="button" aria-busy={action['aria-busy']} disabled={action.disabled} onClick={() => void moderate(item, nextStatus)} className={`ag-btn ${nextStatus === 'visible' ? 'is-primary' : 'is-warn'}`}>
          {action.isPending ? <Loader2 aria-hidden size={14} /> : nextStatus === 'visible' ? <Eye aria-hidden size={14} /> : <EyeOff aria-hidden size={14} />}
          {action.label}
        </button>
      </article>
    })}
  </div>
}
