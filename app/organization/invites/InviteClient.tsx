'use client'
import { useRouter } from 'next/navigation'
type Invite={id:string;role:string;invited_at:string;organizations:{name:string;kind:string;province:string}|null}
export default function InviteClient({ invites }: { invites: Invite[] }) {
  const r = useRouter()
  const respond = async (id: string, status: 'accepted' | 'declined') => {
    await fetch(`/api/organization-invites/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    r.refresh()
  }
  if (!invites.length) return <p className="gp-card gp-muted">ไม่มีคำเชิญที่รอการตอบรับ</p>
  return <div className="gp-stack">{invites.map(i => <article key={i.id} className="gp-card gp-stack">
    <div><h2 className="gp-title">{i.organizations?.name ?? 'องค์กร'}</h2><p className="gp-muted">{i.organizations?.kind} · {i.organizations?.province} · เชิญเป็น {i.role}</p></div>
    <div className="gp-actions">
      <button type="button" className="ui-btn ui-btn-primary" onClick={() => void respond(i.id, 'accepted')}>รับคำเชิญ</button>
      <button type="button" className="ui-btn ui-btn-ghost" onClick={() => void respond(i.id, 'declined')}>ปฏิเสธ</button>
    </div>
  </article>)}</div>
}
