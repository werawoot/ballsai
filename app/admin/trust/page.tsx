import Link from 'next/link'
import { AlertTriangle, ArrowLeft, BadgeCheck, Eye, FileCheck2, Scale, ShieldAlert } from 'lucide-react'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

type CountResult = { count: number | null; error: { code?: string } | null }

function Metric({ value, label, note, tone = 'navy' }: { value: number; label: string; note: string; tone?: 'navy' | 'amber' | 'red' | 'green' }) {
  return <article className={`ag-metric ag-is-${tone}`}><b className="ag-value">{value}</b><strong>{label}</strong><small>{note}</small></article>
}

function WorkItem({ icon, title, body, href, state }: { icon: React.ReactNode; title: string; body: string; href: string; state: string }) {
  return <Link href={href} className="ag-queue ag-is-amber"><span>{icon}</span><span><b>{title}</b><small>{body}</small></span><span className="ag-chip">{state}</span></Link>
}

export default async function AdminTrustPage() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/admin/trust')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'admin') redirect('/')

  const [provenance, evidence, disputes, anomalies, explanations] = await Promise.all([
    supabase.from('data_provenance').select('id', { count: 'exact', head: true }),
    supabase.from('verification_evidence').select('id', { count: 'exact', head: true }).eq('review_status', 'pending'),
    supabase.from('data_disputes').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_review']),
    supabase.from('data_anomaly_flags').select('id', { count: 'exact', head: true }).in('status', ['open', 'acknowledged']),
    supabase.from('rank_explanations').select('id', { count: 'exact', head: true }),
  ]) as CountResult[]
  const schemaReady = [provenance, evidence, disputes, anomalies, explanations].every(result => !result.error)
  const count = (result: CountResult) => result.error ? 0 : result.count ?? 0

  return <main className="ag-page">
    <div className="ag-topbar"><Link href="/admin"><ArrowLeft size={17} /> Admin Panel</Link><span>TRUST &amp; INTEGRITY DESK</span></div>
    <section className="ag-hero"><div><p className="ag-eyebrow">OFFICIAL RECORDS · CLOSED BETA</p><h1>KEEP THE GAME<br /><em>CREDIBLE.</em></h1><p>ตรวจหลักฐาน, ข้อโต้แย้ง และสัญญาณผิดปกติโดยไม่เปิดเผยข้อมูลอ่อนไหวของนักกีฬาเกินความจำเป็น</p></div></section>
    {!schemaReady && <section className="ag-alert"><AlertTriangle aria-hidden size={20} /><div><b>Trust Foundation ยังไม่เปิดใช้</b><span>หน้านี้พร้อมแล้ว แต่ต้อง apply <code>sql/31-data-trust-foundation-v1.sql</code> และทดสอบ RLS ก่อนจึงจะอ่านคิวจริงได้</span></div></section>}
    <div className="ag-metrics"><Metric value={count(provenance)} label="Provenance records" note="ข้อมูลที่มีแหล่งอ้างอิง" tone="navy" /><Metric value={count(evidence)} label="Evidence รอตรวจ" note="หลักฐานยังไม่ผ่าน review" tone={count(evidence) ? 'amber' : 'green'} /><Metric value={count(disputes)} label="Disputes เปิดอยู่" note="คัดค้านข้อมูล/ผลแข่งขัน" tone={count(disputes) ? 'red' : 'green'} /><Metric value={count(anomalies)} label="Anomaly flags" note="สัญญาณข้อมูลผิดปกติ" tone={count(anomalies) ? 'red' : 'green'} /></div>
    <div className="ag-cols">
      <section className="ag-panel"><p className="ag-eyebrow">REVIEW QUEUE</p><h2>ตัดสินใจจากหลักฐาน ไม่ใช่ความรู้สึก</h2><div className="ag-list"><WorkItem icon={<FileCheck2 size={19} />} title="ตรวจหลักฐาน" body="ยืนยันแหล่งที่มาและระดับการตรวจสอบก่อนยกระดับข้อมูล" href="/admin/trust" state={schemaReady ? `${count(evidence)} รอตรวจ` : 'รอ SQL31'} /><WorkItem icon={<Scale size={19} />} title="ข้อโต้แย้งข้อมูล" body="เปิด case, เก็บเหตุผล, และบันทึกผลการพิจารณาที่ตรวจย้อนหลังได้" href="/admin/trust" state={schemaReady ? `${count(disputes)} เปิดอยู่` : 'รอ SQL31'} /><WorkItem icon={<ShieldAlert size={19} />} title="สัญญาณผิดปกติ" body="ตรวจผลซ้ำ, คะแนนกระโดด, หรือ pattern การบันทึกที่เสี่ยง" href="/admin/trust" state={schemaReady ? `${count(anomalies)} flags` : 'รอ SQL31'} /></div></section>
      <aside className="ag-side"><section className="ag-panel is-dark"><p className="ag-eyebrow">RANK EXPLAINABILITY</p><h2>คำตอบของคำถาม “ทำไมคนนี้ Rank นี้?”</h2><p>Rank explanation {schemaReady ? `${count(explanations)} รายการ` : 'จะเริ่มเก็บหลัง SQL31'} ต้องชี้กลับถึง rating event และระดับการยืนยันได้</p><Link href="/ranking" className="ag-link-green"><Eye aria-hidden size={14} /> ดู Ranking ปัจจุบัน</Link></section><section className="ag-panel"><p className="ag-eyebrow">GUARDRAIL</p><h2><BadgeCheck aria-hidden size={16} className="ag-ok" />แก้ข้อมูลด้วย event ใหม่</h2><p>Verification history เป็น append-only: การแก้ไขต้องทิ้งเหตุผลและหลักฐาน ไม่เขียนทับประวัติเดิม</p></section></aside>
    </div>
  </main>
}
