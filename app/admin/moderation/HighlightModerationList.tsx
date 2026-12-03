'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EyeOff, ExternalLink, Loader2, Eye, Trash2 } from 'lucide-react'

export type ModerationItem = {
  id: number
  title: string
  mediaType: 'image' | 'video'
  moderationStatus: 'visible' | 'hidden'
  athleteName: string
  createdAt: string
  reports: Array<{ id: number; reason: string; createdAt: string }>
}

export default function HighlightModerationList({ items, emptyText }: { items: ModerationItem[]; emptyText: string }) {
  const router = useRouter()
  const [busyId, setBusyId] = useState(0)
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const moderate = async (item: ModerationItem, action: 'hide' | 'unhide' | 'delete') => {
    if (action === 'delete' && !window.confirm(`ลบ "${item.title}" ของ ${item.athleteName} อย่างถาวร?\n\nไฟล์จะถูกลบออกจากที่เก็บด้วย และกู้คืนไม่ได้`)) return
    setBusyId(item.id)
    setMessage(null)
    const response = await fetch(`/api/highlights/${item.id}/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })
    const payload = await response.json().catch(() => null) as { error?: string; auditRecorded?: boolean; warning?: string } | null
    setBusyId(0)
    if (!response.ok) {
      setMessage({ kind: 'error', text: payload?.error ?? 'ดำเนินการไม่สำเร็จ' })
      return
    }
    const done = action === 'hide' ? 'ซ่อนแล้ว' : action === 'unhide' ? 'แสดงอีกครั้งแล้ว' : 'ลบแล้ว'
    setMessage({
      kind: payload?.auditRecorded === false ? 'error' : 'success',
      text: payload?.auditRecorded === false ? `${item.title}: ${done} แต่ Audit ไม่สำเร็จ กรุณาแจ้งผู้ดูแลฐานข้อมูล` : `${item.title}: ${done}`,
    })
    router.refresh()
  }

  if (items.length === 0) {
    return <p className="ag-empty">{emptyText}</p>
  }

  return (
    <div className="ag-items">
      {message && (
        <p role="status" className={`ag-msg ${message.kind === 'success' ? 'is-ok' : 'is-error'}`}>
          {message.text}
        </p>
      )}

      {items.map(item => {
        const isHidden = item.moderationStatus === 'hidden'
        return (
          <article key={item.id} className={`ag-item${isHidden ? ' is-muted' : ''}`}>
            <div className="ag-item-row">
              <div className="ag-item-body">
                <b>{item.title}</b>
                <p>
                  {item.athleteName} · {item.mediaType === 'video' ? 'วิดีโอ' : 'รูปภาพ'} · {new Date(item.createdAt).toLocaleDateString('th-TH')}
                </p>
              </div>
              {isHidden && <span className="ag-chip">ซ่อนอยู่</span>}
            </div>

            {item.reports.length > 0 && (
              <ul className="ag-reports">
                {item.reports.map(report => (
                  <li key={report.id}>{report.reason} <span>· {new Date(report.createdAt).toLocaleDateString('th-TH')}</span></li>
                ))}
              </ul>
            )}

            <div className="ag-actions">
              <a href={`/api/highlights/${item.id}/media`} target="_blank" rel="noreferrer" className="ag-btn">
                <ExternalLink size={13} /> เปิดดู
              </a>
              <button type="button" onClick={() => moderate(item, isHidden ? 'unhide' : 'hide')} disabled={Boolean(busyId)} className={`ag-btn ${isHidden ? 'is-dark' : 'is-warn'}`}>
                {busyId === item.id ? <Loader2 size={13} /> : isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                {isHidden ? 'แสดงอีกครั้ง' : 'ซ่อนทันที'}
              </button>
              <button type="button" onClick={() => moderate(item, 'delete')} disabled={Boolean(busyId)} className="ag-btn is-danger">
                <Trash2 size={13} /> ลบถาวร
              </button>
            </div>
          </article>
        )
      })}
    </div>
  )
}
