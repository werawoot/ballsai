'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Award, Save } from 'lucide-react'
import { ACTIVE_SEASON } from '@/lib/season'

type Player = { id: string; player_id: string | null; player_name: string; team: string; province: string; position: string }

export default function HallAwardForm({ players }: { players: Player[] }) {
  const router = useRouter()
  const [playerId, setPlayerId] = useState('')
  const [category, setCategory] = useState('mvp')
  const [ageGroup, setAgeGroup] = useState('OPEN')
  const [season, setSeason] = useState(ACTIVE_SEASON)
  const [citation, setCitation] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const player = players.find(item => item.id === playerId)

  const publish = async () => {
    if (!player || !citation.trim()) { setMessage('เลือกนักกีฬาและเขียนคำเชิดชูผลงานก่อน'); return }
    setLoading(true); setMessage('')
    const response = await fetch('/api/admin/hall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        season, category, age_group: ageGroup, province: player.province || null,
        athlete_id: player.player_id, player_rank_id: player.id, athlete_name: player.player_name,
        team_name: player.team || null, position: player.position || null, citation: citation.trim(),
      }),
    })
    const payload = await response.json().catch(() => null) as { error?: string } | null
    setLoading(false)
    if (!response.ok) { setMessage(payload?.error ?? 'เผยแพร่ Hall of Fame ไม่สำเร็จ'); return }
    setMessage('ประกาศเกียรติยศใน Hall of Fame แล้ว')
    setCitation(''); router.refresh()
  }

  return <section className="ag-panel ag-section ag-hall">
    <h2><Award aria-hidden size={20} className="ag-ok" /> ประกาศ Hall of Fame</h2>
    <p>รายการนี้เป็นเกียรติยศถาวร ไม่เปลี่ยนตาม Live Ranking</p>
    <div className="ag-form">
      <select aria-label="นักกีฬา" value={playerId} onChange={event => setPlayerId(event.target.value)}><option value="">เลือกนักกีฬาจาก Ranking</option>{players.map(item => <option key={item.id} value={item.id}>{item.player_name} · {item.team} · {item.province}</option>)}</select>
      <div className="ag-form-row">
        <select aria-label="ประเภทรางวัล" value={category} onChange={event => setCategory(event.target.value)}>{[['champion','CHAMPION'],['mvp','MVP'],['golden_boot','GOLDEN BOOT'],['province_leader','PROVINCE LEADER'],['rising_star','RISING STAR'],['fair_play','FAIR PLAY']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="รุ่นอายุ" value={ageGroup} onChange={event => setAgeGroup(event.target.value)}>{['U12','U15','U18','OPEN'].map(item => <option key={item}>{item}</option>)}</select>
        <input aria-label="Season" value={season} onChange={event => setSeason(event.target.value.slice(0, 12))} placeholder="Season" />
      </div>
      <textarea aria-label="คำเชิดชูผลงาน" value={citation} onChange={event => setCitation(event.target.value.slice(0, 280))} rows={4} placeholder="คำเชิดชูผลงาน เช่น MVP จากฟอร์มที่โดดเด่นตลอดการแข่งขัน" />
    </div>
    {message && <p role="status" className={`ag-msg ag-section ${message.startsWith('ประกาศ') ? 'is-ok' : 'is-error'}`}>{message}</p>}
    <button type="button" disabled={loading} onClick={publish} className="ag-btn is-primary is-wide"><Save size={17} />{loading ? 'กำลังประกาศ…' : 'ประกาศสู่ HALL OF FAME'}</button>
  </section>
}
