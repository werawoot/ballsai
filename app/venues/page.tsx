import Link from 'next/link'
import { Building2, Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import VenueCard from '@/components/VenueCard'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import Pagination from '@/components/Pagination'
import { fetchPublishedVenuesPage, type PublishedVenue } from '@/lib/public-venues'
import { parsePage } from '@/lib/pagination'

export default async function VenuesPage(props: { searchParams: Promise<{ page?: string | string[] }> }) {
  const searchParams = await props.searchParams
  const supabase = await createServerSupabaseClient()
  const page = parsePage(searchParams?.page)
  const now = new Date()
  let venues: PublishedVenue[] = []
  let hasNext = false
  try {
    ({ venues, hasNext } = await fetchPublishedVenuesPage(supabase, { page, now }))
  } catch (error) {
    // Same as before pagination: a failed read shows the empty state, not an error page.
    console.error(JSON.stringify({ level: 'error', event: 'public_venues_fetch_failed', page, error: error instanceof Error ? error.message : error }))
  }
  const t = await getTranslations('venues')

  return <GlassPage wide header={<PageHeader actions={<Link href="/venue" className="bds-page-header-link"><Plus size={14} aria-hidden="true" /><span>{t('listYourVenue')}</span></Link>} />} kicker={t('eyebrow')} title={<>{t('titleTop')} {t('titleBottom')}</>} lead={t('intro')}>
    {venues.length === 0
      ? <div className="gp-card gp-empty">
        <Building2 size={34} aria-hidden="true" />
        <h2 className="gp-title is-centre">{t('emptyTitle')}</h2>
        <p className="gp-muted">{t('emptyBody')}</p>
        <Link href="/venue" className="ui-btn ui-btn-primary ui-btn-sm"><Plus size={16} aria-hidden="true" /> {t('addVenue')}</Link>
      </div>
      : <div className="vn-grid">{venues.map(venue => <VenueCard key={venue.id} venue={venue} now={now} />)}</div>}
    <Pagination basePath="/venues" page={page} hasNext={hasNext} />
  </GlassPage>
}
