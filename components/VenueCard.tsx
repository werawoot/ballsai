import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { CalendarClock, ChevronRight, LayoutGrid, MapPin } from 'lucide-react'
import VenuePitchCover from '@/components/VenuePitchCover'
import { venueCardStats, type VenueCardCourt } from '@/lib/venue-card-stats'
import { provinceName } from '@/lib/thai-provinces'
import { sportName } from '@/lib/venue-sport'
import '@/app/venues/venues.css'

export type VenueCardVenue = {
  id: string
  name: string
  province: string
  description: string
  venue_courts: VenueCardCourt[] | null
}

// Venue photos are not in the schema yet, so the cover is always the drawn pitch. When a
// migration adds them this is the one place that has to start passing them through.
export default function VenueCard({ venue, now }: { venue: VenueCardVenue; now?: Date }) {
  const t = useTranslations('venues')
  const locale = useLocale()
  const stats = venueCardStats(venue.venue_courts, now)
  const province = provinceName(venue.province, locale)
  const openLabel = stats.openSlotCount > 0 ? t('openShort', { count: stats.openSlotCount }) : t('noSlots')
  return <Link href={`/venues/${venue.id}`} aria-label={t('cardLabel', { name: venue.name, province })} className="vn-card">
    <VenuePitchCover height={152} />
    <div className="vn-card-body">
      <div className="vn-chips">
        <span className="vn-chip"><MapPin size={14} aria-hidden="true" /> {province}</span>
        <span className={`gl-status ${stats.openSlotCount > 0 ? 'is-open' : 'is-muted'}`}>{openLabel}</span>
      </div>
      <h2>{venue.name}</h2>
      {venue.description && <p className="vn-card-text">{venue.description}</p>}
      <div className="vn-chips">{stats.sports.map(sport => <span key={sport} className="vn-chip">{sportName(sport, t)}</span>)}</div>
      <div className="vn-card-foot">
        <span className="gp-meta"><LayoutGrid size={15} aria-hidden="true" /> {t('courts', { count: stats.courtCount })}</span>
        <span className="gp-meta"><CalendarClock size={15} aria-hidden="true" /> {t('slots', { count: stats.openSlotCount })}</span>
        <b className={stats.priceLabel ? undefined : 'is-none'}>{stats.priceLabel ?? t('noPrice')} <ChevronRight size={16} aria-hidden="true" /></b>
      </div>
    </div>
  </Link>
}
