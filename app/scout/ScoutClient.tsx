'use client'
import { useLocale, useTranslations } from 'next-intl'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Bookmark, MapPin, Search, SlidersHorizontal, X } from 'lucide-react'
import { SCOUT_MIN_POWERS, SCOUT_POSITIONS, type ScoutAthlete, type ScoutFilters } from '@/lib/scout'
import { THAI_PROVINCES, provinceName } from '@/lib/thai-provinces'
import type { Locale } from '@/i18n/config'
import './scout.css'

export type { ScoutAthlete }
export type Shortlist = { athlete_id: string; note: string }

// The filters are a plain GET form: the database filters and pages (T52, sql/94), so a
// search reaches every public athlete, not only the ones already on screen.
export default function ScoutClient({ athletes, initialShortlist, filters, byRating, pagination }: { athletes: ScoutAthlete[]; initialShortlist: Shortlist[]; filters: ScoutFilters; byRating: boolean; pagination: ReactNode }) {
  const tl = useTranslations('labels')
  const locale = useLocale() as Locale
  const [shortlist, setShortlist] = useState(initialShortlist)
  const [note, setNote] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const saved = new Map(shortlist.map(item => [item.athlete_id, item]))
  const update = async (athleteId: string, remove = false) => {
    setBusy(athleteId); setMessage('')
    const response = await fetch('/api/scout-shortlist', { method: remove ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ athleteId, note: note[athleteId] ?? '' }) })
    const data = await response.json().catch(() => null) as { error?: string } | null
    setBusy(null)
    if (response.status === 401) { setMessage('กรุณาเข้าสู่ระบบก่อนบันทึก Shortlist'); return }
    if (!response.ok) { setMessage(data?.error ?? 'ดำเนินการไม่สำเร็จ'); return }
    setShortlist(items => remove ? items.filter(item => item.athlete_id !== athleteId) : [...items.filter(item => item.athlete_id !== athleteId), { athlete_id: athleteId, note: note[athleteId] ?? '' }])
  }
  // Column tracks live in globals.css (.scout-layout, .scout-filters): they must change with
  // the screen width, and an inline style cannot hold a media query.
  return <div className="scout-layout">
    <section style={{ minWidth: 0 }}>
      <form action="/scout" method="get" className="gp-card gp-stack">
        <div className="scout-filters">
          <label className="scout-filter-search gp-icon-input"><Search size={16} aria-hidden="true" /><input name="q" type="search" defaultValue={filters.search} maxLength={60} placeholder={tl('scoutBoard.searchPlaceholder')} aria-label={tl('scoutBoard.searchLabel')} className="gp-input" /></label>
          <select name="province" defaultValue={filters.province ?? ''} aria-label={tl('scoutBoard.provinceLabel')} className="gp-input"><option value="">{tl('scoutBoard.allProvinces')}</option>{THAI_PROVINCES.map(v => <option key={v} value={v}>{provinceName(v, locale)}</option>)}</select>
          <select name="position" defaultValue={filters.position ?? ''} aria-label={tl('scoutBoard.positionLabel')} className="gp-input"><option value="">{tl('scoutBoard.allPositions')}</option>{SCOUT_POSITIONS.map(v => <option key={v}>{v}</option>)}</select>
          <select name="power" defaultValue={filters.minPower ?? ''} aria-label={tl('scoutBoard.powerLabel')} disabled={!byRating} className="gp-input"><option value="">{tl('scoutBoard.allPower')}</option>{SCOUT_MIN_POWERS.map(v => <option key={v} value={v}>{v.toLocaleString('en-US')}+</option>)}</select>
        </div>
        <button type="submit" className="ui-btn ui-btn-primary">{tl('scoutBoard.search')}</button>
      </form>
      {!byRating && <p role="status" className="gp-note scout-gap">{tl('scoutBoard.fallback')}</p>}
      <p className="gp-meta scout-gap"><SlidersHorizontal size={15} aria-hidden="true" /> แสดงเฉพาะนักกีฬาที่อนุญาตเผยแพร่{byRating ? ` · ${tl('scoutBoard.order')}` : ''}</p>
      <div className="gp-stack">
        {athletes.map(a => {
          const isSaved = saved.has(a.user_id)
          return <article key={a.user_id} className={`gp-card gp-stack${isSaved ? ' scout-saved' : ''}`}>
            <div className="scout-athlete">
              <Link href={a.player_path}><b>{a.display_name}</b><span className="gp-meta"><MapPin size={15} aria-hidden="true" /> {a.province ?? 'ไม่ระบุ'} · {a.position ?? 'N/A'} · {a.current_team ?? 'ไม่ระบุทีม'}</span></Link>
              {a.power !== null ? <b className="scout-power">{a.power.toLocaleString()}</b> : <span className="gl-status is-muted">{tl('scoutBoard.starter')}</span>}
            </div>
            <div className="scout-note">
              <input value={note[a.user_id] ?? saved.get(a.user_id)?.note ?? ''} onChange={e => setNote({ ...note, [a.user_id]: e.target.value })} placeholder="โน้ตส่วนตัว (ไม่บังคับ)" aria-label="โน้ตส่วนตัว (ไม่บังคับ)" className="gp-input" />
              <button type="button" disabled={busy === a.user_id} onClick={() => void update(a.user_id, isSaved)} aria-label={tl('scoutBoard.title')} aria-pressed={isSaved} className="ui-btn ui-btn-ghost ui-btn-sm">{isSaved ? <X size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}</button>
            </div>
          </article>
        })}
      </div>
      {athletes.length === 0 && <p role="status" className="gp-card gp-empty gp-muted">{tl('scoutBoard.empty')}</p>}
      {pagination}
    </section>
    <aside className="gp-card gp-stack scout-shortlist">
      <div><p className="ui-eyebrow">{tl('scoutBoard.eyebrow')}</p><h2 className="gp-title">{tl('scoutBoard.title')}</h2></div>
      <p className="gp-muted">{tl('scoutBoard.privacy')}</p>
      <p className="gp-muted"><b className="scout-power">{shortlist.length}</b> นักกีฬาที่ติดตาม</p>
      {message && <p role="status" className="gp-alert">{message}</p>}
      <p className="gp-muted">{tl('scoutBoard.powerNote')}</p>
    </aside>
  </div>
}
