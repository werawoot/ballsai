'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'

export default function DeletePlayerButton({ playerId }: { playerId: string }) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()

  const handleDelete = async () => {
    if (!confirm('ลบนักกีฬานี้?')) return
    setLoading(true)
    setMessage('')
    const response = await fetch(`/api/admin/rankings/${playerId}`, { method: 'DELETE' })
    const payload = await response.json().catch(() => null) as { error?: string } | null
    setLoading(false)
    if (!response.ok) {
      setMessage(payload?.error ?? 'ลบ Ranking ไม่สำเร็จ')
      return
    }
    router.refresh()
  }

  return (
    <div>
      <button type="button" onClick={handleDelete} disabled={loading} className="ag-btn is-danger">
        <Trash2 aria-hidden size={15} /> {loading ? '...' : 'ลบ'}
      </button>
      {message && <small role="alert" className="ag-field-error">{message}</small>}
    </div>
  )
}
