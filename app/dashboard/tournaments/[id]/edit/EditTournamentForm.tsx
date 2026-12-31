'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ACTIVE_SEASON } from '@/lib/season'
import { Banknote, Calendar, FileText, MapPin, Phone, Save, Trophy, Users } from 'lucide-react'
import GlassField from '@/components/GlassField'
import '../../../dashboard.css'

type TournamentRecord = {
  id: string
  name: string
  description: string | null
  location: string
  start_date: string
  end_date: string | null
  fee: number
  promptpay: string | null
  max_teams: number | null
  status: string
}

export default function EditTournamentForm({ tournament, canOpen = true }: { tournament: TournamentRecord; canOpen?: boolean }) {
  const [name, setName] = useState(tournament.name)
  const [description, setDescription] = useState(tournament.description ?? '')
  const [location, setLocation] = useState(tournament.location)
  const [startDate, setStartDate] = useState(tournament.start_date)
  const [endDate, setEndDate] = useState(tournament.end_date ?? '')
  const [fee, setFee] = useState(String(tournament.fee ?? 0))
  const [promptpay, setPromptpay] = useState(tournament.promptpay ?? '')
  const [maxTeams, setMaxTeams] = useState(String(tournament.max_teams ?? 16))
  // A draft stays a draft until opened (ADR-013); it never goes back. Only an organizer opens one.
  const isDraft = tournament.status === 'draft'
  const td = useTranslations('tournamentDraft')
  const [status, setStatus] = useState(isDraft ? 'draft' : tournament.status === 'closed' ? 'closed' : 'open')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const router = useRouter()

  const handleSubmit = async () => {
    if (!name || !location || !startDate || !fee) {
      setMessage('กรุณากรอกข้อมูลที่จำเป็นให้ครบ')
      return
    }

    setLoading(true)
    setMessage('')
    setSuccess(false)

    const response = await fetch(`/api/tournaments/${tournament.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        description,
        location,
        startDate,
        endDate,
        fee: Number(fee),
        promptpay,
        maxTeams: Number(maxTeams) || 16,
        ...(status === tournament.status ? {} : { status }),
      }),
    })

    if (response.status === 401) {
      setLoading(false)
      router.push('/login')
      return
    }

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      setMessage(data?.error ?? 'บันทึกรายการไม่สำเร็จ')
    } else {
      setSuccess(true)
      setMessage('บันทึกรายการสำเร็จ')
      router.refresh()
    }

    setLoading(false)
  }

  return (
    <>
      <section className="gp-card">
        <h2 className="gp-title"><Trophy size={18} aria-hidden="true" /> ข้อมูลรายการ</h2>
        <GlassField icon={<Trophy size={16} />} label="ชื่อรายการ" value={name} onChange={setName} placeholder={`เช่น อยุธยา คัพ ${ACTIVE_SEASON}`} required />
        <GlassField icon={<FileText size={16} />} label="รายละเอียด" value={description} onChange={setDescription} placeholder="รายละเอียดของรายการแข่งขัน" rows={3} />
      </section>

      <section className="gp-card">
        <h2 className="gp-title"><MapPin size={18} aria-hidden="true" /> สถานที่และวันเวลา</h2>
        <GlassField icon={<MapPin size={16} />} label="สถานที่" value={location} onChange={setLocation} placeholder="เช่น สนามกีฬาอยุธยา" required />
        <GlassField icon={<Calendar size={16} />} label="วันที่แข่ง" value={startDate} onChange={setStartDate} type="date" required />
        <GlassField icon={<Calendar size={16} />} label="วันสิ้นสุด (ถ้ามี)" value={endDate} onChange={setEndDate} type="date" />
      </section>

      <section className="gp-card">
        <h2 className="gp-title"><Banknote size={18} aria-hidden="true" /> ค่าสมัครและการชำระเงิน</h2>
        <GlassField icon={<Banknote size={16} />} label="ค่าสมัคร (บาท)" value={fee} onChange={setFee} placeholder="500" type="number" required />
        <GlassField icon={<Phone size={16} />} label="เบอร์ PromptPay" value={promptpay} onChange={setPromptpay} placeholder="08x-xxx-xxxx" type="tel" />
        <GlassField icon={<Users size={16} />} label="จำนวนทีมสูงสุด" value={maxTeams} onChange={setMaxTeams} placeholder="16" type="number" required />
      </section>

      <section className="gp-card">
        <h2 className="gp-title">สถานะรับสมัคร</h2>
        {!canOpen && <p className="gp-muted">{td('editNote')}</p>}
        {canOpen && <div className="od-choice" role="group" aria-label="สถานะรับสมัคร">
          {[
            ...(isDraft ? [{ value: 'draft', label: td('badge') }] : []),
            { value: 'open', label: 'เปิดรับสมัคร' },
            ...(isDraft ? [] : [{ value: 'closed', label: 'ปิดรับสมัคร' }]),
          ].map(option => <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => setStatus(option.value)}>{option.label}</button>)}
        </div>}
      </section>

      {message && <p role={success ? 'status' : 'alert'} className={success ? 'gp-ok' : 'gp-alert'}>{message}</p>}
      <button type="button" onClick={handleSubmit} disabled={loading} className="ui-btn ui-btn-primary">
        <Save size={18} aria-hidden="true" /> {loading ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
      </button>
    </>
  )
}
