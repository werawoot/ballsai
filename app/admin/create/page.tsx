'use client'

import BrandMark from '@/components/BrandMark'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Link2, Save, Search } from 'lucide-react'
import Link from 'next/link'
import { ACTIVE_SEASON } from '@/lib/season'

type AthleteAccount = {
  user_id: string
  display_name: string
  current_team?: string | null
  province?: string | null
  position?: string | null
}

export default function CreatePlayerPage() {
  const [form, setForm] = useState({
    player_name: '', team: '', province: '', position: 'FW',
    ovr: 60, pts: 1000, pac: 70, sho: 70, pas: 70, dri: 70, def: 70, rank_change: 0
  })
  const [loading, setLoading] = useState(false)
  const [loadingAccounts, setLoadingAccounts] = useState(true)
  const [athleteAccounts, setAthleteAccounts] = useState<AthleteAccount[]>([])
  const [accountQuery, setAccountQuery] = useState('')
  const [selectedPlayerId, setSelectedPlayerId] = useState('')
  const [message, setMessage] = useState('')
  const router = useRouter()

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      setLoadingAccounts(true)
      void fetch(`/api/admin/athletes/search?unlinked=1&q=${encodeURIComponent(accountQuery)}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() : Promise.reject(new Error('SEARCH_FAILED')))
        .then((payload: { accounts?: AthleteAccount[] }) => setAthleteAccounts(payload.accounts ?? []))
        .catch(error => { if (error instanceof Error && error.name !== 'AbortError') setMessage('ค้นหาบัญชีนักกีฬาไม่สำเร็จ') })
        .finally(() => { if (!controller.signal.aborted) setLoadingAccounts(false) })
    }, 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [accountQuery])

  const selectAthleteAccount = (playerId: string) => {
    setSelectedPlayerId(playerId)
    const account = athleteAccounts.find(item => item.user_id === playerId)
    if (!account) return
    setForm(current => ({
      ...current,
      player_name: account.display_name,
      team: account.current_team || '',
      province: account.province || '',
      position: account.position || 'FW',
    }))
  }

  const handleSubmit = async () => {
    if (!selectedPlayerId) {
      setMessage('กรุณาเลือก Athlete Account ก่อนสร้าง Ranking')
      return
    }
    if (!form.player_name || !form.team || !form.province) {
      setMessage('กรุณากรอกชื่อ ทีม และจังหวัดให้ครบ')
      return
    }
    setLoading(true)
    const response = await fetch('/api/admin/rankings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, player_id: selectedPlayerId }),
    })
    const payload = await response.json().catch(() => null) as { error?: string } | null
    if (!response.ok) {
      setMessage(payload?.error ?? 'สร้าง Ranking ไม่สำเร็จ')
    } else {
      router.push('/admin')
    }
    setLoading(false)
  }

  const blocked = loading || loadingAccounts || !selectedPlayerId
  return (
    <main className="ag-page is-narrow">
      <header className="ag-topbar">
        <Link href="/" className="ag-brand"><BrandMark size={22} /> DOENSAI.com</Link>
        <Link href="/admin"><ArrowLeft size={16} /> กลับ</Link>
      </header>

      <section className="ag-hero"><div><h1>เพิ่ม<br /><em>นักกีฬา</em></h1></div></section>

      <div className="ag-form ag-section">
        <section className={`ag-panel${selectedPlayerId ? ' is-linked' : ''}`}>
          <h2><Link2 aria-hidden size={17} /> เชื่อม Athlete Account</h2>
          <div className="ag-search-field">
            <Search aria-hidden size={16} />
            <input value={accountQuery} onChange={event => { setAccountQuery(event.target.value); setSelectedPlayerId('') }} placeholder="ค้นหาชื่อนักกีฬา" aria-label="ค้นหา Athlete Account" />
          </div>
          <select aria-label="เลือกบัญชีนักกีฬา" value={selectedPlayerId} onChange={event => selectAthleteAccount(event.target.value)} disabled={loadingAccounts}>
            <option value="">{loadingAccounts ? 'กำลังโหลดบัญชี...' : 'เลือกบัญชีนักกีฬา'}</option>
            {athleteAccounts.map(account => <option key={account.user_id} value={account.user_id}>{account.display_name} · {account.current_team || account.province || 'DOENSAI.com Athlete'}</option>)}
          </select>
          {!loadingAccounts && athleteAccounts.length === 0 && <p className="ag-hint is-warn">ไม่พบบัญชีที่ยังไม่มี Ranking ลองค้นหาด้วยชื่ออื่น</p>}
          <p className="ag-hint">ค้นหาจาก Server ครั้งละไม่เกิน 20 บัญชี และแสดงเฉพาะ Athlete Account ที่ยังไม่มี Ranking ใน {ACTIVE_SEASON}</p>
        </section>

        <section className="ag-panel">
          <h2 className="ag-caps">ข้อมูลทั่วไป</h2>
          <div className="ag-form">
            {[['ชื่อนักกีฬา *', 'player_name'], ['ทีม/สโมสร *', 'team'], ['จังหวัด *', 'province']].map(([label, key]) => (
              <div key={key}>
                <label htmlFor={`create-${key}`}>{label}</label>
                <input id={`create-${key}`} value={form[key as keyof typeof form] as string} onChange={e => setForm({ ...form, [key]: e.target.value })} />
              </div>
            ))}
            <div>
              <span className="ag-label">ตำแหน่ง</span>
              <div className="ag-seg">
                {['FW', 'MF', 'DF', 'GK'].map(pos => (
                  <button type="button" key={pos} aria-pressed={form.position === pos} onClick={() => setForm({ ...form, position: pos })}>{pos}</button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="ag-panel">
          <h2 className="ag-caps">Rating V1</h2>
          <div className="ag-num-grid">
            {[['OVR', 'ovr'], ['POWER RATING', 'pts'], ['PAC', 'pac'], ['SHO', 'sho'], ['PAS', 'pas'], ['DRI', 'dri'], ['DEF', 'def'], ['LAST CHANGE', 'rank_change']].map(([label, key]) => (
              <div key={key}>
                <label htmlFor={`create-${key}`}>{label}</label>
                <input id={`create-${key}`} type="number" value={form[key as keyof typeof form] as number} onChange={e => setForm({ ...form, [key]: parseInt(e.target.value) || 0 })} />
              </div>
            ))}
          </div>
        </section>

        {message && <p role="alert" className="ag-msg is-error">{message}</p>}

        <button type="button" onClick={handleSubmit} disabled={blocked} className="ag-btn is-primary is-wide">
          <Save aria-hidden size={18} /> {loading ? 'กำลังบันทึก...' : 'เพิ่มนักกีฬา'}
        </button>
      </div>
    </main>
  )
}
