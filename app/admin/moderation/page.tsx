import BrandMark from '@/components/BrandMark'
import Link from 'next/link'
import { ArrowLeft, ChevronRight, ShieldAlert } from 'lucide-react'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import HighlightModerationList, { type ModerationItem } from './HighlightModerationList'

type ReportRow = {
  id: number
  highlight_id: number
  reason: string
  created_at: string
}

type HighlightRow = {
  id: number
  title: string
  media_type: 'image' | 'video'
  moderation_status: 'visible' | 'hidden'
  athlete_id: string
  created_at: string
}

export default async function HighlightModerationPage(props: { searchParams?: Promise<{ queue?: string; before?: string }> }) {
  const searchParams = await props.searchParams
  const supabase = await createServerSupabaseClient()
  const queueMode = searchParams?.queue === 'hidden' ? 'hidden' : 'reported'
  const before = searchParams?.before && !Number.isNaN(Date.parse(searchParams.before)) ? searchParams.before : null

  // Reports are read first: the queue is driven by what someone flagged, and the hidden
  // list below is the record of what the team has already acted on.
  let reportQuery = supabase
      .from('athlete_highlight_reports')
      .select('id, highlight_id, reason, created_at')
      .is('resolved_at', null)
      .order('created_at', { ascending: false })
      .limit(26)
  let hiddenQuery = supabase
      .from('athlete_highlights')
      .select('id, title, media_type, moderation_status, athlete_id, created_at')
      .eq('moderation_status', 'hidden')
      .order('created_at', { ascending: false })
      .limit(26)
  if (before) {
    if (queueMode === 'reported') reportQuery = reportQuery.lt('created_at', before)
    else hiddenQuery = hiddenQuery.lt('created_at', before)
  }
  const [{ data: reports, error: reportsError }, { data: hidden }] = await Promise.all([
    reportQuery,
    hiddenQuery,
  ])

  const rawReportRows = (reports ?? []) as ReportRow[]
  const rawHiddenRows = (hidden ?? []) as HighlightRow[]
  const hasMore = queueMode === 'reported' ? rawReportRows.length > 25 : rawHiddenRows.length > 25
  const reportRows = rawReportRows.slice(0, 25)
  const hiddenRows = rawHiddenRows.slice(0, 25)
  const reportedIds = [...new Set(reportRows.map(report => report.highlight_id))]

  const { data: reported } = reportedIds.length
    ? await supabase
      .from('athlete_highlights')
      .select('id, title, media_type, moderation_status, athlete_id, created_at')
      .in('id', reportedIds)
    : { data: [] as HighlightRow[] }

  const highlightRows = [...((reported ?? []) as HighlightRow[]), ...hiddenRows]
  const athleteIds = [...new Set(highlightRows.map(row => row.athlete_id))]
  const { data: athletes } = athleteIds.length
    ? await supabase.from('athlete_profiles').select('user_id, display_name').in('user_id', athleteIds)
    : { data: [] as Array<{ user_id: string; display_name: string }> }

  const athleteName = new Map((athletes ?? []).map(athlete => [athlete.user_id, athlete.display_name || 'ไม่ระบุชื่อ']))
  const toItem = (row: HighlightRow): ModerationItem => ({
    id: row.id,
    title: row.title,
    mediaType: row.media_type,
    moderationStatus: row.moderation_status,
    athleteName: athleteName.get(row.athlete_id) ?? 'ไม่ระบุชื่อ',
    createdAt: row.created_at,
    reports: reportRows
      .filter(report => report.highlight_id === row.id)
      .map(report => ({ id: report.id, reason: report.reason, createdAt: report.created_at })),
  })

  const queue = ((reported ?? []) as HighlightRow[]).map(toItem)
  const hiddenItems = hiddenRows.map(toItem)
  const setupNeeded = Boolean(reportsError)
  const cursorRows = queueMode === 'reported' ? reportRows : hiddenRows
  const nextCursor = hasMore ? cursorRows.at(-1)?.created_at : null

  return (
    <main className="ag-page is-narrow">
      <div className="ag-topbar"><Link href="/" className="ag-brand"><BrandMark size={22} /> DOENSAI.com</Link><Link href="/admin"><ArrowLeft size={16} /> กลับ</Link></div>
      <section className="ag-hero">
        <div>
          <h1>HIGHLIGHT<br /><em>MODERATION</em></h1>
          <p>ตรวจเนื้อหาที่ถูกรายงาน · ซ่อนได้ทันทีและกู้คืนได้</p>
        </div>
      </section>

      {setupNeeded && (
        <div className="ag-alert">
          <div>ยังอ่านคิวรายงานไม่ได้ — กรุณา apply <code>sql/highlight-moderation-v1.sql</code> ใน Supabase project ที่ถูกต้องก่อน</div>
        </div>
      )}

      <nav aria-label="ตัวกรองคิว Moderation" className="ag-tabs">
        <Link href="/admin/moderation?queue=reported" aria-current={queueMode === 'reported' ? 'page' : undefined}>รายงานรอตรวจ</Link>
        <Link href="/admin/moderation?queue=hidden" aria-current={queueMode === 'hidden' ? 'page' : undefined}>เนื้อหาที่ซ่อน</Link>
      </nav>

      {queueMode === 'reported' && <section className="ag-panel ag-section">
        <h2><ShieldAlert aria-hidden size={17} className="ag-warn" /> รอตรวจ ({queue.length})</h2>
        <HighlightModerationList items={queue} emptyText="ไม่มีเนื้อหาที่ถูกรายงานรอตรวจ" />
      </section>}

      {queueMode === 'hidden' && <section className="ag-panel ag-section">
        <h2>ซ่อนอยู่ ({hiddenItems.length})</h2>
        <HighlightModerationList items={hiddenItems} emptyText="ยังไม่มีเนื้อหาที่ถูกซ่อน" />
      </section>}

      {nextCursor && <div className="ag-center"><Link href={`/admin/moderation?queue=${queueMode}&before=${encodeURIComponent(nextCursor)}`} className="ag-more">ดูรายการถัดไป <ChevronRight size={15} /></Link></div>}
    </main>
  )
}
