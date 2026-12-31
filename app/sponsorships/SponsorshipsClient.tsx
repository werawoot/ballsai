'use client'

import { useState } from 'react'
import { CalendarDays, Handshake, MapPin, ShieldCheck } from 'lucide-react'

export type PublicOpportunity = { id: string; title: string; description: string; sport: string; province: string; age_note: string; benefit_note: string; deadline_at: string | null; created_at: string; sponsor_profiles: { brand_name: string } | null }

export default function SponsorshipsClient({ opportunities, appliedIds, signedIn }: { opportunities: PublicOpportunity[]; appliedIds: string[]; signedIn: boolean }) {
  const [applied, setApplied] = useState(appliedIds); const [note, setNote] = useState<Record<string, string>>({}); const [busy, setBusy] = useState<string | null>(null); const [message, setMessage] = useState('')
  const apply = async (id: string) => { if (!signedIn) { window.location.href = `/login?next=/sponsorships`; return } setBusy(id); setMessage(''); const response = await fetch('/api/sponsorship-interests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opportunityId: id, message: note[id] ?? '' }) }); const data = await response.json().catch(() => null) as { error?: string } | null; setBusy(null); if (!response.ok) { setMessage(data?.error ?? 'ส่งความสนใจไม่สำเร็จ'); return }; setApplied(items => [...new Set([...items, id])]); setMessage('ส่งความสนใจแล้ว แบรนด์จะเห็นเฉพาะข้อมูลที่คุณอนุญาตเผยแพร่') }
  const failed = message.includes('ไม่สำเร็จ') || message.includes('ต้อง')
  return <div className="gp-stack">
    <p className="gp-note"><ShieldCheck size={16} aria-hidden="true" /> BallDoenSai ไม่เผยอีเมล เบอร์โทร หรือข้อมูลผู้ปกครองให้แบรนด์ในหน้านี้ การสมัครคือการแสดงความสนใจ ไม่ใช่การรับข้อเสนอหรือทำสัญญา</p>
    {message && <p role="status" className={failed ? 'gp-alert' : 'gp-ok'}>{message}</p>}
    {opportunities.length === 0
      ? <div className="gp-card gp-empty"><Handshake size={34} aria-hidden="true" /><h2 className="gp-title is-centre">ยังไม่มีโอกาสที่เปิดรับ</h2><p className="gp-muted">กลับมาตรวจสอบอีกครั้งเมื่อมีแบรนด์เปิดโอกาสใหม่</p></div>
      : <div className="gp-columns">{opportunities.map(item => {
        const isApplied = applied.includes(item.id)
        return <article key={item.id} className="gp-card gp-stack">
          <div>
            <p className="ui-eyebrow">{item.sponsor_profiles?.brand_name ?? 'DOENSAI PARTNER'}</p>
            <h2 className="gp-title">{item.title}</h2>
            <p className="gp-muted">{item.description}</p>
          </div>
          <div>
            {item.province && <p className="gp-meta"><MapPin size={15} aria-hidden="true" /> {item.province}</p>}
            <p className="gp-meta">{item.sport === 'futsal' ? 'ฟุตซอล' : 'ฟุตบอล'}{item.age_note ? ` · ${item.age_note}` : ''}</p>
            {item.benefit_note && <p className="gp-meta"><Handshake size={15} aria-hidden="true" /> {item.benefit_note}</p>}
            {item.deadline_at && <p className="gp-meta"><CalendarDays size={15} aria-hidden="true" /> ปิดรับ {new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' }).format(new Date(item.deadline_at))}</p>}
          </div>
          {isApplied ? <p className="gp-ok">คุณแสดงความสนใจแล้ว</p> : <>
            <textarea value={note[item.id] ?? ''} onChange={e => setNote({ ...note, [item.id]: e.target.value })} maxLength={600} placeholder="บอกสั้น ๆ ว่าทำไมคุณสนใจ (ไม่บังคับ)" aria-label="บอกสั้น ๆ ว่าทำไมคุณสนใจ (ไม่บังคับ)" className="gp-input" />
            <button type="button" disabled={busy === item.id} onClick={() => void apply(item.id)} className="ui-btn ui-btn-primary">{busy === item.id ? 'กำลังส่ง...' : signedIn ? 'แสดงความสนใจ' : 'เข้าสู่ระบบเพื่อแสดงความสนใจ'}</button>
          </>}
        </article>
      })}</div>}
  </div>
}
