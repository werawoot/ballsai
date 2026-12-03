'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { SLIP_REVIEW_REASON, type SlipReviewDecision } from '@/lib/admin-tournaments'

// An admin decides one slip waiting on an organizer (owner, 3 Dec 2026: "ยืนยัน/ปฏิเสธได้ + บันทึก";
// sql/118). The slip opens through the 60-second signed link of /api/payments/[id]/slip. Both
// buttons need a reason first, and each asks once more, because the decision cannot be undone here.
export default function SlipReview({ paymentId, teamName }: { paymentId: string; teamName: string }) {
  const t = useTranslations('adminTournaments')
  const apiErrors = useTranslations('apiErrors')
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<SlipReviewDecision | null>(null)
  const [message, setMessage] = useState('')
  const tooShort = reason.trim().length < SLIP_REVIEW_REASON.min
  const fieldId = `slip-reason-${paymentId}`

  const decide = async (decision: SlipReviewDecision) => {
    if (busy || tooShort) return
    if (!window.confirm(t(decision === 'confirm' ? 'reviewConfirmAsk' : 'reviewRejectAsk', { team: teamName }))) return
    setBusy(decision)
    setMessage('')
    const response = await fetch('/api/admin/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId, decision, reason }) }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as { code?: string } | null : null
    setBusy(null)
    if (!response?.ok) {
      setMessage(data?.code && apiErrors.has(data.code as never) ? apiErrors(data.code as never) : apiErrors('requestInvalid'))
      return
    }
    router.refresh()
  }

  return <div className="ao-review">
    <a href={`/api/payments/${paymentId}/slip`} target="_blank" rel="noreferrer" className="ao-page-link">{t('reviewOpenSlip')}</a>
    <label htmlFor={fieldId}>{t('reviewReason')}</label>
    <input id={fieldId} value={reason} required minLength={SLIP_REVIEW_REASON.min} maxLength={SLIP_REVIEW_REASON.max} aria-describedby={`${fieldId}-rule`} onChange={event => setReason(event.target.value)} placeholder={t('reviewReasonHint')} />
    <small id={`${fieldId}-rule`} className="ao-muted">{t('reviewReasonRule')}</small>
    <div className="ao-actions">
      <button type="button" className="ao-approve" disabled={busy !== null || tooShort} onClick={() => decide('confirm')}>{busy === 'confirm' ? t('reviewWorking') : t('reviewConfirm')}</button>
      <button type="button" className="ao-decline" disabled={busy !== null || tooShort} onClick={() => decide('reject')}>{busy === 'reject' ? t('reviewWorking') : t('reviewReject')}</button>
    </div>
    {message && <p className="ao-error" role="alert">{message}</p>}
  </div>
}
