'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { Building2, CalendarPlus, CalendarX2, Check, CircleDollarSign, Clock3, MapPin, Plus, X } from 'lucide-react'
import { resolveCourtId, resolveVenueId } from '@/lib/venue-owner-form'
import { ownerManageableSlots } from '@/lib/venue-slot-status'
import { provinceName } from '@/lib/thai-provinces'
import type { Locale } from '@/i18n/config'
import { useApiErrorText, type ApiErrorBody } from '@/lib/use-api-error-text'
import VenuePhotoManager from './VenuePhotoManager'
import '../venues/venues.css'
import type { OwnerPhotoRow } from '@/lib/venue-photo-manager'

export type VenueSlot = { id: string; starts_at: string; ends_at: string; price_baht: number; status: 'open' | 'blocked' | 'reserved' }
export type VenueCourt = { id: string; name: string; sport: 'football' | 'futsal'; surface: string; capacity: number | null; venue_slots: VenueSlot[] | null }
export type OwnerVenue = { id: string; name: string; province: string; address: string; contact_phone: string; description: string; amenities: string[]; venue_courts: VenueCourt[] | null }
export type OwnerBooking = {
  id: string; status: 'pending' | 'confirmed' | 'declined' | 'cancelled'; purpose: string; note: string; requested_at: string
  venue_slots: { starts_at: string; ends_at: string; price_baht: number; venue_courts: { name: string; venue_profiles: { name: string } | null } | null } | null
}

// Worded by venueOwner.bookingStatus.<status>.
const STATUS_TONE: Record<OwnerBooking['status'], string> = { pending: 'is-warn', confirmed: 'is-open', declined: 'is-live', cancelled: 'is-muted' }

export type OwnerVenuePhoto = OwnerPhotoRow & { venue_id: string }

export default function VenueOwnerClient({ venues, bookings, photos }: { venues: OwnerVenue[]; bookings: OwnerBooking[]; photos: OwnerVenuePhoto[] }) {
  const tl = useTranslations('labels')
  const router = useRouter()
  const t = useTranslations('venueOwner')
  const sportName = useTranslations('venues.sport')
  const locale = useLocale() as Locale
  const format = useFormatter()
  const errorText = useApiErrorText()
  // The time zone comes from the provider (Asia/Bangkok), so the owner and the booker read
  // the same clock whatever device they use.
  const dateTime = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' })
  const time = (value: string) => format.dateTime(new Date(value), { timeStyle: 'short' })
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [showCreate, setShowCreate] = useState(venues.length === 0)
  const [venueForm, setVenueForm] = useState({ name: '', province: '', address: '', contactPhone: '', description: '', amenities: '' })
  const [courtForm, setCourtForm] = useState({ venueId: venues[0]?.id ?? '', name: '', sport: 'football' as 'football' | 'futsal', surface: '', capacity: '' })
  const [slotForm, setSlotForm] = useState({ courtId: venues[0]?.venue_courts?.[0]?.id ?? '', startsAt: '', endsAt: '', priceBaht: '' })

  const succeed = (text: string) => setFeedback({ tone: 'success', text })

  const request = async (path: string, method: string, body?: unknown) => {
    setBusy(true); setFeedback(null)
    const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as ApiErrorBody : null
    setBusy(false)
    if (!response || !response.ok) {
      setFeedback({ tone: 'error', text: errorText(data, t('feedback.failed')) })
      return false
    }
    router.refresh(); return true
  }

  const createVenue = async () => {
    const ok = await request('/api/venues', 'POST', { ...venueForm, amenities: venueForm.amenities.split(',').map(item => item.trim()).filter(Boolean) })
    if (ok) { setShowCreate(false); succeed(t('feedback.venueCreated')) }
  }
  const createCourt = async () => {
    const venueId = resolveVenueId(courtForm.venueId, venues)
    if (!venueId) return
    const ok = await request(`/api/venues/${venueId}/courts`, 'POST', { ...courtForm, venueId, capacity: courtForm.capacity ? Number(courtForm.capacity) : null })
    if (ok) { setCourtForm(value => ({ ...value, name: '', surface: '', capacity: '' })); succeed(t('feedback.courtAdded')) }
  }
  const createSlot = async () => {
    const courtId = resolveCourtId(slotForm.courtId, courts)
    if (!courtId) return
    const ok = await request('/api/venue-slots', 'POST', { ...slotForm, courtId, priceBaht: Number(slotForm.priceBaht) })
    if (ok) { setSlotForm(value => ({ ...value, startsAt: '', endsAt: '', priceBaht: '' })); succeed(t('feedback.slotOpened')) }
  }
  const respond = async (bookingId: string, status: 'confirmed' | 'declined') => {
    const ok = await request(`/api/venue-bookings/${bookingId}`, 'PATCH', { status })
    if (ok) succeed(status === 'confirmed' ? t('feedback.bookingConfirmed') : t('feedback.bookingDeclined'))
  }
  const closeSlot = async (slotId: string) => {
    if (!window.confirm(t('feedback.confirmCloseSlot'))) return
    const ok = await request(`/api/venue-slots/${slotId}`, 'DELETE')
    if (ok) succeed(t('feedback.slotClosed'))
  }

  const courts = venues.flatMap(venue => (venue.venue_courts ?? []).map(court => ({ ...court, venueName: venue.name })))
  const liveSlots = ownerManageableSlots(courts)
  const input = (label: string, value: string, onChange: (value: string) => void, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="gp-field"><span>{label}</span><input {...props} value={value} onChange={event => onChange(event.target.value)} className="gp-input" /></label>

  return <div className="gp-stack">
    {feedback && <p role="status" aria-live="polite" className={feedback.tone === 'error' ? 'gp-alert' : 'gp-ok'}>{feedback.text}</p>}

    <section className="gp-figures">
      <div className="gp-card gp-figure"><Building2 size={20} aria-hidden="true" /><b>{venues.length}</b><span>{t('stats.myVenues')}</span></div>
      <div className="gp-card gp-figure"><Clock3 size={20} aria-hidden="true" /><b>{bookings.filter(item => item.status === 'pending').length}</b><span>{t('stats.pending')}</span></div>
      <div className="gp-card gp-figure"><Check size={20} aria-hidden="true" /><b>{bookings.filter(item => item.status === 'confirmed').length}</b><span>{t('stats.confirmed')}</span></div>
    </section>

    {showCreate && <section className="gp-card">
      <p className="ui-eyebrow">{tl('venueDesk.setup')}</p>
      <h2 className="gp-title"><Building2 size={20} aria-hidden="true" /> {t('create.title')}</h2>
      <div className="vn-fields">
        {input(t('create.name'), venueForm.name, value => setVenueForm({ ...venueForm, name: value }), { placeholder: t('create.namePlaceholder') })}
        {input(t('create.province'), venueForm.province, value => setVenueForm({ ...venueForm, province: value }), { placeholder: t('create.provincePlaceholder') })}
        {input(t('create.contact'), venueForm.contactPhone, value => setVenueForm({ ...venueForm, contactPhone: value }), { placeholder: t('create.contactPlaceholder') })}
        {input(t('create.address'), venueForm.address, value => setVenueForm({ ...venueForm, address: value }), { placeholder: t('create.addressPlaceholder') })}
      </div>
      {input(t('create.amenities'), venueForm.amenities, value => setVenueForm({ ...venueForm, amenities: value }), { placeholder: t('create.amenitiesPlaceholder') })}
      <label className="gp-field"><span>{t('create.description')}</span><textarea value={venueForm.description} onChange={event => setVenueForm({ ...venueForm, description: event.target.value })} rows={3} placeholder={t('create.descriptionPlaceholder')} className="gp-input" /></label>
      <button type="button" disabled={busy} onClick={createVenue} className="ui-btn ui-btn-primary">{busy ? t('create.saving') : t('create.submit')}</button>
    </section>}

    {venues.length > 0 && <>
      <section className="gp-card gp-stack">
        <div className="gp-title-row">
          <div><p className="ui-eyebrow">{tl('venueDesk.mine')}</p><h2 className="gp-title">{t('myVenues.title')}</h2></div>
          <button type="button" onClick={() => setShowCreate(true)} className="ui-btn ui-btn-ghost ui-btn-sm"><Plus size={16} aria-hidden="true" /> {t('myVenues.add')}</button>
        </div>
        {venues.map(venue => <article key={venue.id} className="gp-inset gp-stack">
          <div><b>{venue.name}</b><p className="gp-meta"><MapPin size={15} aria-hidden="true" /> {provinceName(venue.province, locale)} · {venue.address}</p></div>
          <div className="vn-chips">{(venue.venue_courts ?? []).length ? venue.venue_courts?.map(court => <span key={court.id} className="vn-chip">{court.name} · {sportName(court.sport)}</span>) : <p className="gp-note">{t('myVenues.noCourts')}</p>}</div>
          <VenuePhotoManager venueId={venue.id} venueName={venue.name} photos={photos.filter(photo => photo.venue_id === venue.id)} />
        </article>)}
      </section>

      <section className="gp-columns">
        <form method="post" onSubmit={event => { event.preventDefault(); void createCourt() }} className="gp-card">
          <h2 className="gp-title"><Plus size={20} aria-hidden="true" /> {t('court.title')}</h2>
          <label className="gp-field"><span>{t('court.venue')}</span><select value={resolveVenueId(courtForm.venueId, venues)} onChange={event => setCourtForm({ ...courtForm, venueId: event.target.value })} className="gp-input">{venues.map(venue => <option value={venue.id} key={venue.id}>{venue.name}</option>)}</select></label>
          {input(t('court.name'), courtForm.name, value => setCourtForm({ ...courtForm, name: value }), { placeholder: t('court.namePlaceholder') })}
          <label className="gp-field"><span>{t('court.sport')}</span><select value={courtForm.sport} onChange={event => setCourtForm({ ...courtForm, sport: event.target.value as 'football' | 'futsal' })} className="gp-input"><option value="football">{sportName('football')}</option><option value="futsal">{sportName('futsal')}</option></select></label>
          {input(t('court.surface'), courtForm.surface, value => setCourtForm({ ...courtForm, surface: value }), { placeholder: t('court.surfacePlaceholder') })}
          {input(t('court.capacity'), courtForm.capacity, value => setCourtForm({ ...courtForm, capacity: value }), { type: 'number', min: 1 })}
          <button disabled={busy} className="ui-btn ui-btn-ghost">{t('court.submit')}</button>
        </form>
        <form method="post" onSubmit={event => { event.preventDefault(); void createSlot() }} className="gp-card">
          <h2 className="gp-title"><CalendarPlus size={20} aria-hidden="true" /> {t('slot.title')}</h2>
          {courts.length === 0 ? <p className="gp-muted">{t('slot.needCourt')}</p> : <>
            <label className="gp-field"><span>{t('slot.court')}</span><select value={resolveCourtId(slotForm.courtId, courts)} onChange={event => setSlotForm({ ...slotForm, courtId: event.target.value })} className="gp-input">{courts.map(court => <option value={court.id} key={court.id}>{court.venueName} · {court.name}</option>)}</select></label>
            {input(t('slot.start'), slotForm.startsAt, value => setSlotForm({ ...slotForm, startsAt: value }), { type: 'datetime-local' })}
            {input(t('slot.end'), slotForm.endsAt, value => setSlotForm({ ...slotForm, endsAt: value }), { type: 'datetime-local' })}
            {input(t('slot.price'), slotForm.priceBaht, value => setSlotForm({ ...slotForm, priceBaht: value }), { type: 'number', min: 0, placeholder: t('slot.pricePlaceholder') })}
            <button disabled={busy} className="ui-btn ui-btn-primary">{t('slot.submit')}</button>
          </>}
        </form>
      </section>

      <section className="gp-card gp-stack">
        <div><p className="ui-eyebrow">{tl('venueDesk.slots')}</p><h2 className="gp-title"><Clock3 size={20} aria-hidden="true" /> {t('openSlots.title')}</h2></div>
        {liveSlots.length === 0 ? <p className="gp-muted">{t('openSlots.empty')}</p> : liveSlots.map(slot => <article key={slot.id} className="gp-inset vn-row">
          <div><b>{slot.venueName} · {slot.courtName}</b><p className="gp-muted">{dateTime(slot.starts_at)} – {time(slot.ends_at)} · ฿{format.number(slot.price_baht)}</p><span className={`gl-status ${slot.canClose ? 'is-open' : 'is-warn'}`}>{t(`openSlots.status.${slot.status}`)}</span></div>
          {slot.canClose
            ? <button type="button" disabled={busy} onClick={() => void closeSlot(slot.id)} aria-label={t('openSlots.closeLabel', { venue: slot.venueName, court: slot.courtName })} className="ui-btn ui-btn-ghost ui-btn-sm is-danger"><CalendarX2 size={16} aria-hidden="true" /> {t('openSlots.close')}</button>
            : <p className="gp-muted">{t('openSlots.cannotClose')}</p>}
        </article>)}
      </section>
    </>}

    <section className="gp-card gp-stack">
      <div><p className="ui-eyebrow">{tl('venueDesk.inbox')}</p><h2 className="gp-title"><CircleDollarSign size={20} aria-hidden="true" /> {t('inbox.title')}</h2></div>
      {bookings.length === 0 ? <p className="gp-muted">{t('inbox.empty')}</p> : bookings.map(booking => {
        const info = booking.venue_slots
        return <article key={booking.id} className="gp-inset gp-stack">
          <div>
            <div className="gp-title-row"><b>{info?.venue_courts?.venue_profiles?.name ?? t('inbox.venueFallback')}</b><span className={`gl-status ${STATUS_TONE[booking.status]}`}>{t(`bookingStatus.${booking.status}`)}</span></div>
            <p className="gp-muted">{info?.venue_courts?.name ?? t('inbox.courtFallback')} · {info ? dateTime(info.starts_at) : ''}</p>
            <p className="vn-purpose">{booking.purpose}</p>
            {booking.note && <p className="gp-muted">{booking.note}</p>}
          </div>
          {booking.status === 'pending' && <div className="gp-actions">
            <button type="button" disabled={busy} onClick={() => void respond(booking.id, 'confirmed')} className="ui-btn ui-btn-primary ui-btn-sm"><Check size={16} aria-hidden="true" /> {t('inbox.confirm')}</button>
            <button type="button" disabled={busy} onClick={() => void respond(booking.id, 'declined')} className="ui-btn ui-btn-ghost ui-btn-sm is-danger"><X size={16} aria-hidden="true" /> {t('inbox.decline')}</button>
          </div>}
        </article>
      })}
    </section>
  </div>
}
