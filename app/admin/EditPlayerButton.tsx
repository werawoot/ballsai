'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link2, Pencil, Save, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { SKILL_KEYS, SKILL_NOT_ASSESSED, type SkillKey } from '@/lib/skill-ratings'

type PlayerRecord = {
  id: string
  player_id?: string | null
  player_name: string
  team: string
  province: string
  position: string
  ovr: number
  pts: number
  pac: number | null
  sho: number | null
  pas: number | null
  dri: number | null
  def: number | null
  rank_change: number
}

type AthleteAccount = {
  user_id: string
  display_name: string
  current_team?: string | null
  province?: string | null
  position?: string | null
  hasRanking: boolean
}

export default function EditPlayerButton({
  player,
}: {
  player: PlayerRecord
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    player_id: player.player_id ?? '',
    player_name: player.player_name,
    team: player.team,
    province: player.province,
    position: player.position,
    ovr: player.ovr,
    pts: player.pts,
    pac: player.pac,
    sho: player.sho,
    pas: player.pas,
    dri: player.dri,
    def: player.def,
    rank_change: player.rank_change,
  })
  const [message, setMessage] = useState('')
  const [accountQuery, setAccountQuery] = useState(player.player_name)
  const [athleteAccounts, setAthleteAccounts] = useState<AthleteAccount[]>([])
  const [searchingAccounts, setSearchingAccounts] = useState(false)
  const router = useRouter()
  const availableAccounts = useMemo(() => athleteAccounts.filter(account =>
    account.user_id === player.player_id || !account.hasRanking
  ), [athleteAccounts, player.player_id])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      setSearchingAccounts(true)
      void fetch(`/api/admin/athletes/search?q=${encodeURIComponent(accountQuery)}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() : Promise.reject(new Error('SEARCH_FAILED')))
        .then((payload: { accounts?: AthleteAccount[] }) => setAthleteAccounts(payload.accounts ?? []))
        .catch(error => { if (error instanceof Error && error.name !== 'AbortError') setMessage('ค้นหาบัญชีนักกีฬาไม่สำเร็จ') })
        .finally(() => { if (!controller.signal.aborted) setSearchingAccounts(false) })
    }, 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [accountQuery, open])

  const selectAthleteAccount = (playerId: string) => {
    const account = athleteAccounts.find(item => item.user_id === playerId)
    setForm(current => ({
      ...current,
      player_id: playerId,
      ...(account ? {
        player_name: account.display_name || current.player_name,
        team: account.current_team || current.team,
        province: account.province || current.province,
        position: account.position || current.position,
      } : {}),
    }))
  }

  const handleSave = async () => {
    setLoading(true)
    setMessage('')
    const response = await fetch(`/api/admin/rankings/${player.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, player_id: form.player_id || null }),
    })
    const payload = await response.json().catch(() => null) as { error?: string } | null
    setLoading(false)
    if (!response.ok) {
      setMessage(payload?.error ?? 'บันทึก Ranking ไม่สำเร็จ')
      return
    }
    setOpen(false)
    router.refresh()
  }

  // A modal sheet (review, 3 Dec 2026): focus moves in and stays in, Escape closes it, the page
  // behind does not scroll, and focus goes back to "แก้ไข" when it closes.
  const openerRef = useRef<HTMLButtonElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const opener = openerRef.current
    const sheet = sheetRef.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet?.querySelector<HTMLElement>('button, input, select')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); return }
      if (event.key !== 'Tab' || !sheet) return
      const items = [...sheet.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')]
      const first = items[0], last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; opener?.focus() }
  }, [open])

  const titleId = `edit-player-title-${player.id}`
  return (
    <>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)} className="ag-btn is-primary">
        <Pencil aria-hidden size={15} /> แก้ไข
      </button>

      {open && (
        <div className="ag-sheet-backdrop">
          <div ref={sheetRef} className="ag-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <div className="ag-sheet-head">
              <h2 id={titleId}>แก้ไขนักกีฬา</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="ปิด" className="ag-icon-btn"><X aria-hidden size={22} /></button>
            </div>

            <div className="ag-form">
              <div className={`ag-panel${form.player_id ? ' is-linked' : ''}`}>
                <label htmlFor={`athlete-account-${player.id}`} className="ag-label"><Link2 aria-hidden size={14} /> ATHLETE ACCOUNT</label>
                <input value={accountQuery} onChange={event => setAccountQuery(event.target.value)} placeholder="พิมพ์ชื่อนักกีฬาเพื่อค้นหา" aria-label="ค้นหา Athlete Account" />
                <select id={`athlete-account-${player.id}`} value={form.player_id} onChange={event => selectAthleteAccount(event.target.value)} className="ag-gap-top">
                  <option value="">ยังไม่เชื่อมบัญชี</option>
                  {form.player_id && !availableAccounts.some(account => account.user_id === form.player_id) && <option value={form.player_id}>{player.player_name} · บัญชีที่เชื่อมอยู่</option>}
                  {availableAccounts.map(account => <option key={account.user_id} value={account.user_id}>{account.display_name} · {account.current_team || account.province || 'DOENSAI.com Athlete'}</option>)}
                </select>
                <p className="ag-hint">{searchingAccounts ? 'กำลังค้นหา…' : 'แสดงไม่เกิน 20 บัญชีจากการค้นหา ระบบไม่โหลดรายชื่อทั้งหมดขึ้นมาในครั้งเดียว'}</p>
              </div>

              {[['ชื่อนักกีฬา', 'player_name'], ['ทีม', 'team'], ['จังหวัด', 'province']].map(([label, key]) => (
                <div key={key}>
                  <label htmlFor={`${key}-${player.id}`}>{label}</label>
                  <input id={`${key}-${player.id}`} value={form[key as 'player_name' | 'team' | 'province']} onChange={e => setForm({ ...form, [key]: e.target.value })} />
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

              <div className="ag-num-grid">
                {[['OVR', 'ovr'], ['POWER', 'pts'], ['PAC', 'pac'], ['SHO', 'sho'], ['PAS', 'pas'], ['DRI', 'dri'], ['DEF', 'def'], ['CHANGE', 'rank_change']].map(([label, key]) => (
                  <div key={key}>
                    <label htmlFor={`${key}-${player.id}`}>{label}</label>
                    {/* An empty skill box means not assessed yet (T32) and is saved as empty. */}
                    <input id={`${key}-${player.id}`} type="number" value={form[key as keyof typeof form] ?? ''} placeholder={SKILL_KEYS.includes(key as SkillKey) ? SKILL_NOT_ASSESSED : undefined} onChange={e => setForm({ ...form, [key]: SKILL_KEYS.includes(key as SkillKey) && e.target.value === '' ? null : parseInt(e.target.value) || 0 })} />
                  </div>
                ))}
              </div>
            </div>

            {message && <p role="alert" className="ag-msg is-error ag-gap-top">{message}</p>}

            <button type="button" onClick={handleSave} disabled={loading} className="ag-btn is-primary is-wide">
              <Save aria-hidden size={18} /> {loading ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
