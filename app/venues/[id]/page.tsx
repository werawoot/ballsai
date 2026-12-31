import { notFound } from 'next/navigation'
import { MapPin, Phone } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import BookingRequestClient, { type AvailableSlot } from '../BookingRequestClient'
import VenueGallery from './VenueGallery'
import { venueCardStats } from '@/lib/venue-card-stats'
import { publicGalleryPhotos, type PublicPhotoRow } from '@/lib/venue-photo-public'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import '../venues.css'
import { provinceName } from '@/lib/thai-provinces'
import { sportName } from '@/lib/venue-sport'

type SlotRow = AvailableSlot & { status: string }
type Venue = { id: string; name: string; province: string; address: string; contact_phone: string; description: string; amenities: string[]; venue_courts: { id: string; name: string; sport: string; surface: string; capacity: number | null; venue_slots: SlotRow[] | null }[] | null }

export default async function VenueDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const { data } = await supabase.from('venue_profiles').select('id, name, province, address, contact_phone, description, amenities, venue_courts(id, name, sport, surface, capacity, venue_slots(id, starts_at, ends_at, price_baht, status))').eq('id', params.id).eq('is_published', true).maybeSingle()
  if (!data) notFound()
  const venue = data as unknown as Venue

  // Only approved photos are listed, and only their ids and captions reach the browser.
  // The stored object path stays on the server; the gallery asks the view route for a
  // short-lived signed URL per id. A missing venue_photos table (SQL43 not applied) just
  // leaves the gallery empty and the drawn placeholder in its place.
  const { data: photoRows } = await supabase
    .from('venue_photos')
    .select('id, venue_id, moderation_status, caption, sort_order, is_cover')
    .eq('venue_id', venue.id)
    .eq('moderation_status', 'visible')
  const photos = publicGalleryPhotos(photoRows as PublicPhotoRow[] | null)
  const stats = venueCardStats(venue.venue_courts)
  const t = await getTranslations('venues')
  const province = provinceName(venue.province, await getLocale())
  const slots = (venue.venue_courts ?? []).flatMap(court => (court.venue_slots ?? []).filter(slot => slot.status === 'open' && new Date(slot.starts_at) > new Date()).map(slot => ({ ...slot, venue_courts: { name: court.name, sport: court.sport } }))).sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  return <GlassPage wide header={<PageHeader back={{ href: '/venues', label: t('allVenues') }} />}
    top={<VenueGallery venueName={venue.name} venueId={venue.id} photos={photos} />}
    kicker={province} title={venue.name} lead={venue.description || t('defaultDescription')}
    extra={<div className="vn-chips vn-hero-chips">
      {stats.sports.map(sport => <span key={sport} className="vn-chip">{sportName(sport, t)}</span>)}
      <span className="vn-chip">{t('courts', { count: stats.courtCount })}</span>
      <span className={`vn-chip${stats.openSlotCount > 0 ? ' is-open' : ''}`}>{stats.openSlotCount > 0 ? t('openSlots', { count: stats.openSlotCount }) : t('noSlots')}</span>
      {stats.priceLabel && <span className="vn-chip">{stats.priceLabel}</span>}
    </div>}>
    <div className="gp-columns">
      <div className="gp-stack">
        <article className="gp-card gp-stack">
          <h2 className="gp-title">{t('details')}</h2>
          <p className="gp-meta"><MapPin size={16} aria-hidden="true" /> {venue.address}, {province}</p>
          <p className="gp-meta"><Phone size={16} aria-hidden="true" /> {venue.contact_phone}</p>
          {venue.amenities.length > 0 && <div className="vn-chips">{venue.amenities.map(item => <span key={item} className="vn-chip">{item}</span>)}</div>}
        </article>
        <article className="gp-card gp-stack">
          <h2 className="gp-title">{t('courtsTitle')}</h2>
          {(venue.venue_courts ?? []).length ? venue.venue_courts?.map(court => <div key={court.id} className="gp-inset vn-court"><b>{court.name}</b><p className="gp-muted">{sportName(court.sport, t)}{court.surface ? ` · ${court.surface}` : ''}{court.capacity ? ` · ${t('capacity', { count: court.capacity })}` : ''}</p></div>) : <p className="gp-muted">{t('courtsComing')}</p>}
        </article>
      </div>
      <BookingRequestClient slots={slots} />
    </div>
  </GlassPage>
}
