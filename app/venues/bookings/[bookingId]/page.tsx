import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import BookingCoordination, { type CoordinationRow, type AvailableSlot } from './BookingCoordination'
import { formatVenueBookingDateTime } from '@/lib/venue-booking-time'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default async function BookingDetails(props: { params: Promise<{ bookingId: string }> }) {
  const params = await props.params
  if (!/^[0-9a-f-]{36}$/i.test(params.bookingId)) notFound()
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect(`/login?next=/venues/bookings/${params.bookingId}`)
  const t = await getTranslations('header')
  const { data: booking } = await db.from('venue_booking_requests').select('id,status,venue_name_snapshot,court_name_snapshot,slot_starts_at_snapshot,price_baht_snapshot').eq('id',params.bookingId).maybeSingle()
  if (!booking) notFound()
  const [{ data: rows, error }, { data: slots, error: optionsError }] = await Promise.all([
    db.from('venue_booking_coordination').select('id,actor_id,kind,body,status,target_snapshot,created_at').eq('booking_id',booking.id).order('created_at'),
    db.rpc('venue_booking_options_beta',{ p_id: booking.id }),
  ])
  return <GlassPage header={<PageHeader back={{ href: '/venues/bookings', label: t('back.myRequests') }} actions={<Link href="/venue" className="bds-page-header-link"><span>{t('manageVenues')}</span></Link>} />}
    title={<>{booking.venue_name_snapshot} · {booking.court_name_snapshot}</>} lead={<>{formatVenueBookingDateTime(booking.slot_starts_at_snapshot)} · ฿{booking.price_baht_snapshot}</>}>
    {error || optionsError ? <p role="alert" className="gp-alert">ยังเปิดการประสานงานไม่ได้ กรุณาติดต่อทีมงาน</p> : <BookingCoordination bookingId={booking.id} status={booking.status} userId={user.id} rows={(rows ?? []) as CoordinationRow[]} slots={(slots ?? []) as AvailableSlot[]} />}
  </GlassPage>
}
