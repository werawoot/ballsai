import Link from 'next/link'
import { ArrowLeft, Building2, ImageIcon } from 'lucide-react'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import VenuePhotoModerationList, { type VenuePhotoModerationItem } from './VenuePhotoModerationList'

type PhotoRow = {
  id: string
  venue_id: string
  caption: string
  is_cover: boolean
  moderation_status: VenuePhotoModerationItem['status']
  created_at: string
  venue_profiles: { name: string; province: string } | null
}

export const dynamic = 'force-dynamic'

export default async function VenuePhotoModerationPage(props: { searchParams?: Promise<{ queue?: string }> }) {
  const searchParams = await props.searchParams
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'admin') redirect('/')

  const queue = searchParams?.queue === 'visible' || searchParams?.queue === 'hidden' ? searchParams.queue : 'pending'
  const { data, error } = await supabase
    .from('venue_photos')
    .select('id, venue_id, caption, is_cover, moderation_status, created_at, venue_profiles!inner(name, province)')
    .eq('moderation_status', queue)
    .order('created_at', { ascending: false })
    .limit(50)
  const items = ((data ?? []) as unknown as PhotoRow[]).map(row => ({
    id: row.id, venueId: row.venue_id, venueName: row.venue_profiles?.name ?? 'ไม่ระบุสนาม',
    province: row.venue_profiles?.province ?? 'ไม่ระบุจังหวัด', caption: row.caption,
    isCover: row.is_cover, status: row.moderation_status, createdAt: row.created_at,
  }))

  return <main className="ag-page is-narrow">
    <div className="ag-topbar"><Link href="/admin/operations"><ArrowLeft size={17} /> Command Center</Link><span>ADMIN ONLY</span></div>
    <section className="ag-hero"><div><p className="ag-eyebrow">VENUE SAFETY QUEUE</p><h1>VENUE PHOTO<br /><em>MODERATION.</em></h1><p>อนุมัติภาพที่เหมาะสมก่อนเผยแพร่ หรือซ่อนภาพที่ไม่ควรแสดงต่อผู้เล่น</p></div></section>
    <nav aria-label="คิวตรวจรูปสนาม" className="ag-tabs">
      {[['pending', 'รอตรวจ'], ['visible', 'เผยแพร่'], ['hidden', 'ซ่อนแล้ว']].map(([key, label]) => <Link key={key} href={`/admin/venue-photos?queue=${key}`} aria-current={queue === key ? 'page' : undefined}>{label}</Link>)}
    </nav>
    {error ? <p className="ag-alert">ยังอ่านคิวรูปสนามไม่ได้ กรุณาตรวจว่า SQL43 ถูก apply แล้ว</p> : <section className="ag-panel ag-section"><h2><ImageIcon aria-hidden className="ag-ok" size={20} /> {queue === 'pending' ? 'รูปที่รอตรวจ' : queue === 'visible' ? 'รูปที่เผยแพร่แล้ว' : 'รูปที่ถูกซ่อน'}</h2><VenuePhotoModerationList items={items} /></section>}
    <p className="ag-foot is-icon"><Building2 aria-hidden size={14} /> การตัดสินจะผ่าน SQL43 RPC และบันทึก Audit log อัตโนมัติ</p>
  </main>
}
