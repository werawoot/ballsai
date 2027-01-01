'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { goFresh } from '@/lib/fresh-navigation'
import { ACTIVE_SEASON } from '@/lib/season'
import { Trophy, MapPin, Calendar, Banknote, FileText, Phone, CheckCircle, Users } from 'lucide-react'
import GlassField from '@/components/GlassField'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { useTranslations } from 'next-intl'
import '../dashboard.css'

export default function CreateTournamentPage() {
  const tl = useTranslations('labels')
  const td = useTranslations('tournamentDraft')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [fee, setFee] = useState('')
  const [promptpay, setPromptpay] = useState('')
  const [maxTeams, setMaxTeams] = useState('16')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState<'open' | 'draft' | null>(null)
  const [message, setMessage] = useState('')
  const router = useRouter()

  const handleSubmit = async () => {
    if (!name || !location || !startDate || !fee) {
      setMessage('กรุณากรอกข้อมูลที่จำเป็นให้ครบ')
      return
    }

    setLoading(true)
    setMessage('')

    const response = await fetch('/api/tournaments', {
      method: 'POST',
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
      }),
    })

    if (response.status === 401) {
      setLoading(false)
      router.push('/login')
      return
    }

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      setMessage(data?.error ?? 'เกิดข้อผิดพลาดในการสร้างรายการ')
    } else {
      // An applicant's tournament is a draft until an admin approves them (ADR-013).
      const data = (await response.json().catch(() => null)) as { status?: string } | null
      const saved = data?.status === 'draft' ? 'draft' : 'open'
      setSuccess(saved)
      setTimeout(() => goFresh(router, saved === 'draft' ? '/organizer-request' : '/dashboard', 'push'), 2000)
    }

    setLoading(false)
  }

  const header = <PageHeader back={{ href: '/dashboard', label: tl('dashboardLabels.back') }} />
  if (success) {
    return (
      <GlassPage header={header}>
        <div role="status" className="gp-card gp-empty">
          <CheckCircle size={56} strokeWidth={1.5} aria-hidden="true" />
          <h1 className="gp-title is-centre">{success === 'draft' ? td('savedTitle') : 'สร้างรายการสำเร็จ!'}</h1>
          <p className="gp-muted">{success === 'draft' ? td('savedText') : 'กำลังพาไปเพิ่มทีมที่หน้าผู้จัด…'}</p>
        </div>
      </GlassPage>
    )
  }

  return (
    <GlassPage header={header} title="สร้างรายการแข่ง" lead="กรอกข้อมูลรายการแข่งขันของคุณ">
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

      {message && <p role="alert" className="gp-alert">{message}</p>}
      <button type="button" onClick={handleSubmit} disabled={loading} className="ui-btn ui-btn-primary">
        {loading ? 'กำลังสร้าง...' : 'สร้างรายการแข่งขัน'}
      </button>
    </GlassPage>
  )
}
