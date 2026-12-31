import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { fetchUnreadNotificationCount } from '@/lib/notification-count'
import NotificationBellLink from '@/components/NotificationBellLink'
import BookingHistoryList from './BookingHistoryList'
import {
  isMissingBookingSnapshotError,
  toVenueBookingHistoryItem,
  VENUE_BOOKING_LEGACY_SELECT,
  VENUE_BOOKING_SNAPSHOT_SELECT,
  type VenueBookingHistoryRow,
} from '@/lib/venue-booking-history'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default async function MyVenueBookingsPage() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/venues/bookings')
  const unreadCount = await fetchUnreadNotificationCount(supabase, user.id)
  const snapshotResult = await supabase.from('venue_booking_requests').select(VENUE_BOOKING_SNAPSHOT_SELECT).eq('requester_id', user.id).order('requested_at', { ascending: false })
  let bookingRows = snapshotResult.data as unknown as VenueBookingHistoryRow[] | null
  if (isMissingBookingSnapshotError(snapshotResult.error)) {
    const legacyResult = await supabase.from('venue_booking_requests').select(VENUE_BOOKING_LEGACY_SELECT).eq('requester_id', user.id).order('requested_at', { ascending: false })
    bookingRows = legacyResult.data as unknown as VenueBookingHistoryRow[] | null
  }
  const bookings = (bookingRows ?? []).map(toVenueBookingHistoryItem)
  return <GlassPage header={<PageHeader actions={<><NotificationBellLink unreadCount={unreadCount} /><Link href="/venues" className="bds-page-header-link"><span>หาสนาม</span></Link></>} />} title="คำขอจองสนาม">
    {bookings.length === 0
      ? <div className="gp-card gp-empty"><CalendarDays size={34} aria-hidden="true" /><p className="gp-muted">ยังไม่มีคำขอจอง</p><Link href="/venues" className="ui-btn ui-btn-primary ui-btn-sm">เลือกสนาม →</Link></div>
      : <BookingHistoryList bookings={bookings} />}
  </GlassPage>
}
