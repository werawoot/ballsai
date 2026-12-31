import { getTranslations } from 'next-intl/server'
import Link from 'next/link'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { ACTIVE_SEASON, ACTIVE_SPORT } from '@/lib/season'
import ScoutClient, { type Shortlist } from './ScoutClient'
import Pagination from '@/components/Pagination'
import { fetchScoutPage, parseScoutFilters } from '@/lib/scout'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

// One page of public athletes, rated first (T52, sql/94); the filters are in the address.
export default async function ScoutPage(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const tl = await getTranslations('labels')
  const filters = parseScoutFilters((await props.searchParams) ?? {})
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  const [{ athletes, hasNext, byRating }, { data: shortlist }] = await Promise.all([
    fetchScoutPage(supabase, filters, { sport: ACTIVE_SPORT, season: ACTIVE_SEASON }),
    user ? supabase.from('scout_shortlists').select('athlete_id, note').eq('scout_id', user.id) : Promise.resolve({ data: [] }),
  ])
  const params = { q: filters.search, province: filters.province ?? '', position: filters.position ?? '', power: filters.minPower ? String(filters.minPower) : '' }
  return <GlassPage wide header={<PageHeader actions={<Link href="/athletes" className="bds-page-header-link"><span>{tl('scout.directory')}</span></Link>} />} kicker={tl('scout.eyebrow')} title={<>{tl('scout.titleLine1')} {tl('scout.titleLine2')}</>} lead="ค้นหาจากผลงานจริง และเก็บมุมมองของคุณไว้เป็นส่วนตัว">
    <ScoutClient athletes={athletes} initialShortlist={(shortlist ?? []) as Shortlist[]} filters={filters} byRating={byRating} pagination={<Pagination basePath="/scout" page={filters.page} hasNext={hasNext} params={params} />} />
  </GlassPage>
}
