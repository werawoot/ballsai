'use client'

import { useState } from 'react'
import { Flag, LoaderCircle } from 'lucide-react'

type Props = { subjectType: 'athlete_profile' | 'player_rank'; subjectId: string }

export default function DisputeDataButton({ subjectType, subjectId }: Props) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('ranking')
  const [description, setDescription] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'success' | 'error'>('idle')

  async function submit() {
    if (description.trim().length < 10) { setState('error'); return }
    setState('sending')
    const response = await fetch('/api/data-disputes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subjectType, subjectId, category, description }) })
    if (response.ok) { setState('success'); setDescription(''); return }
    setState('error')
  }

  return <div style={{ marginTop: 12 }}>
    <button type="button" onClick={() => setOpen(value => !value)} style={{ alignItems: 'center', background: 'transparent', border: '1.5px solid #94A3B8', borderRadius: 999, color: '#0B1220', cursor: 'pointer', display: 'inline-flex', fontSize: 13, fontWeight: 700, gap: 6, minHeight: 44, padding: '0 16px' }}><Flag size={14} /> คัดค้านข้อมูลนี้</button>
    {open && <div style={{ background: 'white', border: '1px solid #E2E8F0', borderRadius: 16, marginTop: 8, padding: 12 }}>
      <label style={{ color: '#475569', display: 'block', fontSize: 13, fontWeight: 600 }}>หัวข้อ</label>
      <select value={category} onChange={event => setCategory(event.target.value)} style={{ border: '1.5px solid #94A3B8', borderRadius: 12, font: 'inherit', fontSize: 16, marginTop: 5, minHeight: 44, padding: 8, width: '100%' }}><option value="ranking">อันดับหรือคะแนน</option><option value="statistics">สถิติ</option><option value="identity">ข้อมูลโปรไฟล์</option><option value="match_result">ผลการแข่งขัน</option><option value="other">อื่น ๆ</option></select>
      <label style={{ color: '#475569', display: 'block', fontSize: 13, fontWeight: 600, marginTop: 10 }}>รายละเอียด</label>
      <textarea value={description} onChange={event => { setDescription(event.target.value); setState('idle') }} minLength={10} maxLength={2000} placeholder="บอกสิ่งที่ไม่ถูกต้องและหลักฐานที่เกี่ยวข้อง" style={{ border: '1.5px solid #94A3B8', borderRadius: 12, boxSizing: 'border-box', font: 'inherit', fontSize: 16, marginTop: 5, minHeight: 82, padding: 8, resize: 'vertical', width: '100%' }} />
      <div style={{ alignItems: 'center', display: 'flex', gap: 8, marginTop: 8 }}><button type="button" disabled={state === 'sending'} onClick={submit} style={{ alignItems: 'center', background: '#16E06E', border: 0, borderRadius: 999, color: '#0B1220', cursor: 'pointer', display: 'inline-flex', fontSize: 14, fontWeight: 700, gap: 6, minHeight: 44, padding: '0 18px' }}>{state === 'sending' && <LoaderCircle size={13} className="spin" />} ส่งคำคัดค้าน</button>{state === 'success' && <span style={{ color: '#0B6B36', fontSize: 13, fontWeight: 700 }}>รับเรื่องแล้ว</span>}{state === 'error' && <span style={{ color: '#B91C1C', fontSize: 13 }}>ตรวจรายละเอียดอย่างน้อย 10 ตัวอักษร หรือระบบยังไม่เปิดใช้</span>}</div>
    </div>}
  </div>
}
