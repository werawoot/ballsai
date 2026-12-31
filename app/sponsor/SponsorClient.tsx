'use client'
import { useTranslations } from 'next-intl'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, FilePlus2, Handshake, ShieldCheck, UsersRound } from 'lucide-react'

export type BrandProfile = { id: string; brand_name: string; description: string; website_url: string }
export type Opportunity = { id: string; title: string; description: string; sport: string; province: string; age_note: string; benefit_note: string; deadline_at: string | null; status: string; created_at: string }
export type Interest = { id: string; opportunity_id: string; message: string; status: string; created_at: string; athlete_profiles: { display_name: string; province: string | null; position: string | null; verification_level: string } | null }

export default function SponsorClient({ profile, opportunities, interests }: { profile: BrandProfile | null; opportunities: Opportunity[]; interests: Interest[] }) {
  const tl = useTranslations('labels')
  const router = useRouter(); const [busy, setBusy] = useState(false); const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [brand, setBrand] = useState({ brandName: profile?.brand_name ?? '', description: profile?.description ?? '', websiteUrl: profile?.website_url ?? '' })
  const [opportunity, setOpportunity] = useState({ title: '', description: '', sport: 'football', province: '', ageNote: '', benefitNote: '', deadlineAt: '' })
  const submit = async (path: string, body: object, success: string) => { setBusy(true); setMessage(null); const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const data = await response.json().catch(() => null) as { error?: string } | null; setBusy(false); setMessage({ ok: response.ok, text: response.ok ? success : data?.error ?? 'ดำเนินการไม่สำเร็จ' }); if (response.ok) router.refresh() }
  const grouped = new Map(opportunities.map(item => [item.id, interests.filter(entry => entry.opportunity_id === item.id)]))
  return <div className="gp-stack">
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
    <section className="gp-figures">
      <div className="gp-card gp-figure"><Handshake size={20} aria-hidden="true" /><b>{opportunities.length}</b><span>โอกาสที่สร้างแล้ว</span></div>
      <div className="gp-card gp-figure"><UsersRound size={20} aria-hidden="true" /><b>{interests.length}</b><span>นักกีฬาสนใจด้วยตนเอง</span></div>
    </section>
    <p className="gp-note"><ShieldCheck size={16} aria-hidden="true" /> ไม่มีข้อมูลติดต่อเด็กในระบบนี้</p>
    <section className="gp-card">
      <p className="ui-eyebrow">{tl('sponsorDesk.brand')}</p>
      <h2 className="gp-title"><BadgeCheck size={20} aria-hidden="true" /> {profile ? 'ข้อมูลแบรนด์' : 'สร้าง Brand Profile'}</h2>
      <label className="gp-field"><span>ชื่อแบรนด์ / องค์กร</span><input required value={brand.brandName} onChange={e => setBrand({ ...brand, brandName: e.target.value })} className="gp-input" placeholder="เช่น BALLSAI Foundation" /></label>
      <label className="gp-field"><span>เว็บไซต์ (ไม่บังคับ)</span><input value={brand.websiteUrl} onChange={e => setBrand({ ...brand, websiteUrl: e.target.value })} className="gp-input" placeholder="https://..." /></label>
      <label className="gp-field"><span>คุณทำอะไร และอยากสนับสนุนแบบไหน</span><textarea value={brand.description} onChange={e => setBrand({ ...brand, description: e.target.value })} className="gp-input" maxLength={1200} placeholder="อธิบายตัวตนและเจตนาของแบรนด์อย่างชัดเจน" /></label>
      <button type="button" disabled={busy} onClick={() => void submit('/api/sponsor/profile', brand, 'บันทึก Brand Profile แล้ว')} className={`ui-btn ${profile ? 'ui-btn-ghost' : 'ui-btn-primary'}`}>{busy ? 'กำลังบันทึก...' : 'บันทึก Brand Profile'}</button>
    </section>
    {profile && <div className="gp-columns">
      <form method="post" onSubmit={event => { event.preventDefault(); void submit('/api/sponsor/opportunities', opportunity, 'เปิดโอกาสสนับสนุนแล้ว') }} className="gp-card">
        <p className="ui-eyebrow">{tl('sponsorDesk.opportunity')}</p>
        <h2 className="gp-title"><FilePlus2 size={20} aria-hidden="true" /> เปิดโอกาสสนับสนุน</h2>
        <label className="gp-field"><span>หัวข้อ</span><input required value={opportunity.title} onChange={e => setOpportunity({ ...opportunity, title: e.target.value })} className="gp-input" placeholder="เช่น ทุนอุปกรณ์สำหรับนักฟุตบอลเยาวชน" /></label>
        <label className="gp-field"><span>รายละเอียด</span><textarea required minLength={20} value={opportunity.description} onChange={e => setOpportunity({ ...opportunity, description: e.target.value })} className="gp-input" placeholder="เกณฑ์และเจตนาของโอกาสนี้" /></label>
        <label className="gp-field"><span>กีฬา</span><select value={opportunity.sport} onChange={e => setOpportunity({ ...opportunity, sport: e.target.value })} className="gp-input"><option value="football">ฟุตบอล</option><option value="futsal">ฟุตซอล</option></select></label>
        <label className="gp-field"><span>จังหวัด (ไม่บังคับ)</span><input value={opportunity.province} onChange={e => setOpportunity({ ...opportunity, province: e.target.value })} className="gp-input" /></label>
        <label className="gp-field"><span>ช่วงอายุ / หมายเหตุ</span><input value={opportunity.ageNote} onChange={e => setOpportunity({ ...opportunity, ageNote: e.target.value })} className="gp-input" placeholder="เช่น อายุ 12–16 ปี" /></label>
        <label className="gp-field"><span>สิ่งที่สนับสนุน</span><input value={opportunity.benefitNote} onChange={e => setOpportunity({ ...opportunity, benefitNote: e.target.value })} className="gp-input" placeholder="เช่น อุปกรณ์, ทุนเดินทาง" /></label>
        <label className="gp-field"><span>ปิดรับ (ไม่บังคับ)</span><input type="datetime-local" value={opportunity.deadlineAt} onChange={e => setOpportunity({ ...opportunity, deadlineAt: e.target.value })} className="gp-input" /></label>
        <button disabled={busy} className="ui-btn ui-btn-primary">{busy ? 'กำลังเปิด...' : 'เผยแพร่โอกาส'}</button>
      </form>
      <section className="gp-card gp-stack">
        <div><p className="ui-eyebrow">{tl('sponsorDesk.interest')}</p><h2 className="gp-title">ผู้ที่แสดงความสนใจ</h2></div>
        {opportunities.length === 0 ? <p className="gp-muted">เปิดโอกาสแรกเพื่อให้ผู้ที่มีโปรไฟล์สาธารณะเลือกสมัครด้วยตัวเอง</p> : opportunities.map(item => <article key={item.id} className="gp-inset">
          <b>{item.title}</b>
          <p className="gp-muted">{grouped.get(item.id)?.length ?? 0} คนสนใจ</p>
          {(grouped.get(item.id) ?? []).map(interest => <div key={interest.id} className="gp-ruled">
            <b>{interest.athlete_profiles?.display_name ?? 'นักกีฬา'}</b><span className="gp-muted"> · {interest.athlete_profiles?.position ?? 'ไม่ระบุตำแหน่ง'} · {interest.athlete_profiles?.province ?? 'ไม่ระบุจังหวัด'}</span>
            {interest.message && <p className="gp-muted">“{interest.message}”</p>}
          </div>)}
        </article>)}
        <p className="gp-muted">ข้อมูลนี้ไม่ใช่การคัดเลือกหรือสัญญา และไม่รวมข้อมูลติดต่อของนักกีฬา</p>
      </section>
    </div>}
  </div>
}
