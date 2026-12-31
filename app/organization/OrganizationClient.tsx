'use client'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
type Org={id:string;name:string;kind:string;province:string;memberCount:number}

export default function OrganizationClient({ organizations }: { organizations: Org[] }) {
  const tl = useTranslations('labels')
  const r = useRouter()
  const [f, setF] = useState({ name: '', kind: 'academy', province: '', description: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const call = async (path: string, body: object, done: string) => {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await response.json().catch(() => null) as { error?: string } | null
    setMsg({ ok: response.ok, text: response.ok ? done : (data?.error ?? 'ไม่สำเร็จ') })
    if (response.ok) r.refresh()
  }
  return <div className="gp-stack">
    {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'gp-ok' : 'gp-alert'}>{msg.text}</p>}
    <section className="gp-card gp-stack">
      <h2 className="gp-title">สร้างองค์กร</h2>
      <input className="gp-input" placeholder="ชื่อองค์กร" aria-label="ชื่อองค์กร" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
      <select className="gp-input" aria-label={tl('organizationPage.eyebrow')} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="academy">{tl('organizationForm.academy')}</option><option value="club">สโมสร</option><option value="school">โรงเรียน</option></select>
      <input className="gp-input" placeholder="จังหวัด" aria-label="จังหวัด" value={f.province} onChange={e => setF({ ...f, province: e.target.value })} />
      <button type="button" className="ui-btn ui-btn-primary" onClick={() => void call('/api/organizations', f, 'สร้างองค์กรแล้ว')}>สร้างองค์กร</button>
    </section>
    {organizations.map(o => <section key={o.id} className="gp-card gp-stack">
      <div><h2 className="gp-title">{o.name}</h2><p className="gp-muted">{o.kind} · {o.province} · {o.memberCount} สมาชิก</p></div>
      <form method="post" className="gp-stack" onSubmit={e => { e.preventDefault(); const q = new FormData(e.currentTarget); void call(`/api/organizations/${o.id}/members`, { email: q.get('email'), role: q.get('role') }, 'ส่งคำเชิญแล้ว') }}>
        <input name="email" type="email" required placeholder="อีเมลสมาชิก" aria-label="อีเมลสมาชิก" className="gp-input" />
        <select name="role" aria-label="เชิญสมาชิก" className="gp-input"><option value="athlete">นักกีฬา</option><option value="coach">โค้ช</option><option value="admin">ผู้ดูแล</option></select>
        <button className="ui-btn ui-btn-ghost">เชิญสมาชิก</button>
      </form>
      <form method="post" className="gp-stack" onSubmit={e => { e.preventDefault(); const q = new FormData(e.currentTarget); void call(`/api/organizations/${o.id}/teams`, { name: q.get('team') }, 'สร้างทีมแล้ว') }}>
        <input name="team" required placeholder="ชื่อทีมองค์กร" aria-label="ชื่อทีมองค์กร" className="gp-input" />
        <button className="ui-btn ui-btn-ghost">สร้างทีม</button>
      </form>
    </section>)}
  </div>
}
