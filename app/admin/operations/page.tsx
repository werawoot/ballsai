import Link from 'next/link'
import { Activity, ArrowLeft, Building2, CalendarDays, ClipboardCheck, Database, Eye, FileWarning, Handshake, HeartHandshake, Landmark, LockKeyhole, Mail, ShieldCheck, UserMinus, UsersRound } from 'lucide-react'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { DELETION_LATE_DAYS, deletionLateSince } from '@/lib/account-deletion'

export const dynamic = 'force-dynamic'

type Tone = 'green' | 'amber' | 'red' | 'navy'

function Metric({ icon, value, title, detail, tone = 'navy' }: { icon: React.ReactNode; value: number; title: string; detail: string; tone?: Tone }) {
  return <article className={`ag-metric ag-is-${tone}`}><div className="ag-metric-head"><span className="ag-icon">{icon}</span><b className="ag-value">{value}</b></div><strong>{title}</strong><small>{detail}</small></article>
}

function Queue({ icon, title, count, detail, href, tone }: { icon: React.ReactNode; title: string; count: number; detail: string; href: string; tone: Tone }) {
  return <Link href={href} className={`ag-queue ag-is-${tone}`}><span>{icon}</span><span><b>{title}</b><small>{detail}</small></span><b className="ag-count">{count}</b></Link>
}

function Tool({ href, icon, title, detail }: { href: string; icon: React.ReactNode; title: string; detail: string }) {
  return <Link href={href} className="ag-tool"><span>{icon}</span><b>{title}</b><small>{detail}</small></Link>
}

export default async function OperationsPage() {
  const s = await createServerSupabaseClient()
  const [summaryResult, slips] = await Promise.all([
    s.rpc('get_admin_command_center_summary'),
    s.storage.getBucket('slips'),
  ])
  const summary = !summaryResult.error && summaryResult.data && typeof summaryResult.data === 'object'
    ? summaryResult.data as Record<string, unknown>
    : null
  const summaryNumber = (key: string) => Number.isFinite(Number(summary?.[key])) ? Number(summary?.[key]) : 0
  const asCount = (count: number) => ({ count, error: null })
  const fallback = summary ? null : await Promise.all([
    s.from('profiles').select('id', { count: 'exact', head: true }), s.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['admin', 'organizer']), s.from('tournaments').select('id', { count: 'exact', head: true }), s.from('teams').select('id', { count: 'exact', head: true }).eq('status', 'pending'), s.from('payments').select('id', { count: 'exact', head: true }).neq('status', 'confirmed'), s.from('match_results').select('id', { count: 'exact', head: true }), s.from('athlete_highlight_reports').select('id', { count: 'exact', head: true }).is('resolved_at', null), s.from('account_deletion_requests').select('id', { count: 'exact', head: true }).is('completed_at', null), s.from('guardian_links').select('id', { count: 'exact', head: true }).eq('status', 'pending'), s.from('venue_booking_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'), s.from('organization_members').select('id', { count: 'exact', head: true }).eq('status', 'pending'), s.from('sponsorship_interests').select('id', { count: 'exact', head: true }).eq('status', 'submitted'), s.from('venue_profiles').select('id', { count: 'exact', head: true }), s.from('organizations').select('id', { count: 'exact', head: true }),
  ])
  const [profiles, managers, tournaments, teams, payments, results, reports, deletions, guardians, bookings, invites, interests, venues, organizations] = fallback ?? [
    asCount(summaryNumber('profiles')), asCount(summaryNumber('managers')), asCount(summaryNumber('tournaments')),
    asCount(summaryNumber('pending_teams')), asCount(summaryNumber('pending_payments')), asCount(summaryNumber('results')),
    asCount(summaryNumber('open_highlight_reports')), asCount(summaryNumber('open_deletion_requests')),
    asCount(summaryNumber('pending_guardian_links')), asCount(summaryNumber('pending_venue_bookings')),
    asCount(summaryNumber('pending_organization_invites')), asCount(summaryNumber('submitted_sponsor_interests')),
    asCount(summaryNumber('venues')), asCount(summaryNumber('organizations')),
  ]
  const n = (r: { count: number | null; error: unknown }) => r.error ? 0 : r.count ?? 0
  const slipsPrivate = !slips.error && slips.data?.public === false
  const emailReady = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL)
  const rateLimitReady = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
  // PDPA deletion requests waiting DELETION_LATE_DAYS or more (T68): the reminder an admin sees first.
  // One count through account_deletion_requests_open_idx (open requests by requested_at).
  const lateSince = deletionLateSince()
  const lateDeletions = await s.from('account_deletion_requests').select('id', { count: 'exact', head: true }).is('completed_at', null).lt('requested_at', lateSince)
  const late = lateDeletions.error ? 0 : lateDeletions.count ?? 0
  const attention = n(teams) + n(payments) + n(reports) + n(deletions) + n(guardians) + n(bookings) + n(invites) + n(interests)

  return <main className="ag-page">
    <div className="ag-topbar"><Link href="/admin"><ArrowLeft size={17} /> Admin Panel</Link><span>SYSTEM CONTROL CENTER</span></div>
    <section className="ag-hero"><div><p className="ag-eyebrow">CLOSED BETA COMMAND DESK</p><h1>SEE THE WHOLE<br /><em>PLAYING FIELD.</em></h1><p>ภาพรวม Closed Beta ในหน้าเดียว ใช้เฉพาะตัวเลขสรุปโดยไม่เปิดข้อมูลติดต่อหรือโน้ตส่วนตัวของเด็ก</p></div><div className={`ag-counter${attention ? ' is-busy' : ''}`}><span>คิวที่ต้องดู</span><b>{attention}</b></div></section>
    <div className="ag-metrics"><Metric icon={<UsersRound size={18} />} value={n(profiles)} title="บัญชีในระบบ" detail={`${n(managers)} admin / organizer`} /><Metric icon={<CalendarDays size={18} />} value={n(tournaments)} title="รายการแข่งขัน" detail={`${n(results)} ผลที่บันทึกแล้ว`} /><Metric icon={<Building2 size={18} />} value={n(venues)} title="สนาม" detail={`${n(organizations)} Academy / Club`} /><Metric icon={<Handshake size={18} />} value={n(interests)} title="Sponsor interest" detail="รอแบรนด์ตรวจ" tone={n(interests) ? 'amber' : 'green'} /></div>
    <div className="ag-cols">
      <section className="ag-panel"><p className="ag-eyebrow">ACTION QUEUE</p><h2>สิ่งที่ต้องตัดสินใจ</h2><div className="ag-list"><Queue icon={<ClipboardCheck size={18} />} title="ทีมและสลิปรอตรวจ" count={n(teams) + n(payments)} detail="ตรวจทีมและหลักฐานชำระเงิน" href="/admin/tournaments" tone={n(teams) + n(payments) ? 'amber' : 'green'} /><Queue icon={<FileWarning size={18} />} title="รายงาน Highlight" count={n(reports)} detail="เนื้อหาที่ต้องตรวจโดยผู้ดูแล" href="/admin/moderation" tone={n(reports) ? 'red' : 'green'} /><Queue icon={<HeartHandshake size={18} />} title="Guardian / Organization invites" count={n(guardians) + n(invites)} detail="คำเชื่อมผู้ปกครองและคำเชิญองค์กร" href="/guardian" tone={n(guardians) + n(invites) ? 'amber' : 'green'} /><Queue icon={<Landmark size={18} />} title="คำขอจองสนาม" count={n(bookings)} detail="คำขอที่เจ้าของสนามต้องตอบ" href="/venues/bookings" tone={n(bookings) ? 'amber' : 'green'} /><Queue icon={<UserMinus size={18} />} title="คำขอลบข้อมูล" count={n(deletions)} detail={late ? `เกิน ${DELETION_LATE_DAYS} วัน ${late} รายการ · ปิดคำขอแล้วระบบลบบัญชีให้เอง` : "ปิดคำขอแล้วระบบลบบัญชีให้เอง"} href="/admin/deletions" tone={n(deletions) ? 'red' : 'green'} /></div></section>
      <aside className="ag-side"><section className="ag-panel"><p className="ag-eyebrow">BETA READINESS</p><h2>Safety signals</h2><div className="ag-list"><Queue icon={<LockKeyhole size={17} />} title="Payment slips" count={slipsPrivate ? 0 : 1} detail={slipsPrivate ? 'Private bucket + signed URL' : 'ตรวจ Storage bucket'} href="/admin/operations" tone={slipsPrivate ? 'green' : 'red'} /><Queue icon={<Mail size={17} />} title="Transactional email" count={emailReady ? 0 : 1} detail={emailReady ? 'Sender พร้อมใช้งาน' : 'ต้องตั้ง Resend sender'} href="/admin/operations" tone={emailReady ? 'green' : 'amber'} /><Queue icon={<ShieldCheck size={17} />} title="Rate limiting" count={rateLimitReady ? 0 : 1} detail={rateLimitReady ? 'Redis shared limit พร้อม' : 'ใช้ memory fallback'} href="/admin/operations" tone={rateLimitReady ? 'green' : 'amber'} /></div></section><section className="ag-panel is-dark"><p className="ag-eyebrow">CONTROL ROOM</p><h2>เครื่องมือผู้ดูแล</h2><div className="ag-tools"><Tool href="/admin" icon={<Activity size={18} />} title="Rankings" detail="Power Rating" /><Tool href="/dashboard/results" icon={<ClipboardCheck size={18} />} title="Results" detail="บันทึกผลแข่ง" /><Tool href="/admin/moderation" icon={<Eye size={18} />} title="Moderation" detail="Highlight reports" /><Tool href="/admin/infrastructure" icon={<Database size={18} />} title="Infrastructure" detail="ข้อมูลพื้นฐาน" /></div></section></aside>
    </div>
    <p className="ag-foot">{summary ? 'ใช้ Admin summary RPC: คิวงานเป็นค่าจริง ส่วนยอดสะสมขนาดใหญ่เป็นค่าประมาณจากสถิติฐานข้อมูล' : 'ใช้โหมด compatibility จนกว่าจะอนุมัติ SQL34; ค่า 0 อาจหมายถึงยังไม่มีข้อมูล Closed Beta ไม่ใช่ความผิดพลาดของระบบ'}</p>
  </main>
}
