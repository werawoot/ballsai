import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { fetchUnreadNotificationCount } from '@/lib/notification-count'
import NotificationBellLink from '@/components/NotificationBellLink'
import VenueOwnerClient, { type OwnerBooking, type OwnerVenue, type OwnerVenuePhoto } from './VenueOwnerClient'
import VenueOperations from './VenueOperations'
import { fetchOwnerVenues } from '@/lib/owner-venues'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default async function VenueOwnerPage() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/venue')
  const unreadCount = await fetchUnreadNotificationCount(supabase, user.id)
  const t = await getTranslations('venueOwner.page')

  const [{ data: venueRows }, { data: bookingRows }, { data: photoRows }] = await Promise.all([
    // Each court's slots from a week back onward, capped per court (T61, lib/owner-venues).
    fetchOwnerVenues(supabase, user.id).then(({ venues, error }) => ({ data: venues, error })),
    // Inner joins keep this to requests against the viewer's own venues. RLS also lets
    // an owner read their own outgoing requests to other venues; those are not inbox items.
    supabase.from('venue_booking_requests').select('id, status, purpose, note, requested_at, venue_slots!inner(starts_at, ends_at, price_baht, venue_courts!inner(name, venue_profiles!inner(name, owner_id)))').eq('venue_slots.venue_courts.venue_profiles.owner_id', user.id).order('requested_at', { ascending: false }).limit(50),
    // RLS on venue_photos already limits this to the viewer's own venues (or admin);
    // the inner join keeps it to venues this owner owns even for an admin account.
    supabase.from('venue_photos').select('id, venue_id, object_path, caption, sort_order, is_cover, moderation_status, created_at, venue_profiles!inner(owner_id)').eq('venue_profiles.owner_id', user.id).order('sort_order', { ascending: true }),
  ])

  const venues = (venueRows ?? []) as unknown as OwnerVenue[]
  const bookings = (bookingRows ?? []) as unknown as OwnerBooking[]
  return <GlassPage wide header={<PageHeader actions={<><NotificationBellLink unreadCount={unreadCount} /><Link href="/venues" className="bds-page-header-link"><span>{t('allVenues')}</span></Link></>} />} title={<>{t('titleTop')} {t('titleBottom')}</>} lead={t('intro')}>
    <VenueOperations venues={venues} bookings={bookings} />
    <VenueOwnerClient venues={venues} bookings={bookings} photos={(photoRows ?? []) as unknown as OwnerVenuePhoto[]} />
  </GlassPage>
}
