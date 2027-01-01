'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock, Unlock } from 'lucide-react'

export default function ToggleTournamentStatusButton({
  tournamentId,
  status,
  main = false,
}: {
  tournamentId: string
  status: string
  /** A draft waits for this button: it is the card's main one. */
  main?: boolean
}) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()
  const nextStatus = status === 'open' ? 'closed' : 'open'
  const isOpen = status === 'open'

  const toggle = async () => {
    setLoading(true)
    setMessage('')

    const response = await fetch(`/api/tournaments/${tournamentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    })

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      setMessage(data?.error ?? 'อัปเดตสถานะไม่สำเร็จ')
    } else {
      router.refresh()
    }

    setLoading(false)
  }

  return (
    <div>
      <button type="button" onClick={toggle} disabled={loading} className={main ? 'ui-btn ui-btn-primary' : 'ui-btn ui-btn-ghost ui-btn-sm'}>
        {isOpen ? <Lock size={16} aria-hidden="true" /> : <Unlock size={16} aria-hidden="true" />}
        {loading ? 'กำลังบันทึก...' : isOpen ? 'ปิดรับสมัคร' : 'เปิดรับสมัคร'}
      </button>
      {message && <p role="alert" className="od-message">{message}</p>}
    </div>
  )
}
