'use client'

import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { ImageOff, ImagePlus, Loader2, Star, Trash2, ChevronUp, ChevronDown } from 'lucide-react'
import VenuePitchCover from '@/components/VenuePitchCover'
import {
  moderationBadge,
  movePhoto,
  ownerPhotoRows,
  type OwnerPhotoRow,
} from '@/lib/venue-photo-manager'
import {
  VENUE_PHOTO_ACCEPT,
  VENUE_PHOTO_LIMIT,
  VENUE_PHOTO_MAX_MB,
  buildVenuePhotoPath,
  validateVenuePhotoFile,
} from '@/lib/venue-photo-upload'
import { createClient } from '@/lib/supabase'
import { useApiErrorText, type ApiErrorBody } from '@/lib/use-api-error-text'
import { pendingButton, shouldStartAction } from '@/lib/pending-action'
import {
  nextPreviewState,
  previewAltText,
  schedulePreviewRefresh,
  shouldFetchPreview,
  type PreviewState,
} from '@/lib/venue-photo-preview'

type Feedback = { tone: 'success' | 'error'; text: string }

// A step of the upload that failed, named by its message key (venueOwner.photos.errors.*)
// so the catch below can word it in the reader's language.
class UploadStepError extends Error {
  constructor(readonly step: 'unsupported' | 'encode' | 'storage') { super(step) }
}

// Re-encodes to WebP in the browser. SQL43 only accepts a `.webp` object path, and the
// re-encode also drops the camera EXIF block, which can carry GPS coordinates.
async function toWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new UploadStepError('unsupported')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new UploadStepError('encode')), 'image/webp', 0.86))
}

export default function VenuePhotoManager({ venueId, venueName, photos }: {
  venueId: string
  venueName: string
  photos: OwnerPhotoRow[]
}) {
  const t = useTranslations('venueOwner.photos')
  const errorText = useApiErrorText()
  const [pending, setPending] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [previews, setPreviews] = useState<Record<string, PreviewState>>({})
  // Bumped by the expiry timer. It is a dependency of the fetch effect below, which is
  // what actually makes an expired preview reload.
  const [previewTick, setPreviewTick] = useState(0)
  const rows = ownerPhotoRows(photos)
  // The same idle/busy pairs as VENUE_PENDING_COPY, worded in the reader's language.
  const pendingCopy = (action: 'upload' | 'remove' | 'cover' | 'move') =>
    ({ idle: t(`pending.${action}.idle`), busy: t(`pending.${action}.busy`) })
  const altWords = { cover: (name: string) => t('altCover', { name }), numbered: (name: string, number: number) => t('alt', { name, number }) }
  const add = pendingButton({
    pending,
    key: 'upload',
    ...pendingCopy('upload'),
    disabled: photos.length >= VENUE_PHOTO_LIMIT,
  })

  // Signed URLs are minted per photo and never stored. They are short-lived, so the
  // effect refetches once one lapses while the page stays open.
  const loadPreview = useCallback(async (photoId: string) => {
    setPreviews(current => ({ ...current, [photoId]: { status: 'loading' } }))
    const response = await fetch(`/api/venues/${venueId}/photos/${photoId}/preview`).catch(() => null)
    const data = response ? await response.json().catch(() => null) as ({ url?: string; expiresIn?: number } & ApiErrorBody) | null : null
    const state = response?.ok && data?.url && data.expiresIn
      ? nextPreviewState({ ok: true, url: data.url, expiresIn: data.expiresIn }, Date.now())
      : nextPreviewState({ ok: false, error: errorText(data, t('previewFailed')) }, Date.now())
    setPreviews(current => ({ ...current, [photoId]: state }))
  }, [venueId, errorText, t])

  useEffect(() => {
    const now = Date.now()
    for (const photo of photos) {
      if (shouldFetchPreview(previews[photo.id], now)) void loadPreview(photo.id)
    }
  }, [photos, previews, loadPreview, previewTick])

  // shouldFetchPreview alone never runs again once every preview is ready, because
  // nothing re-renders at expiresAt. Arm a timer for the soonest expiry; bumping the
  // tick re-runs the effect above, which is what performs the refetch. Re-armed
  // whenever previews change and cleared on unmount.
  useEffect(() => schedulePreviewRefresh(previews, () => setPreviewTick(tick => tick + 1)), [previews])

  const refresh = () => window.location.reload()

  const call = async (key: string, path: string, method: string, body?: unknown) => {
    setPending(key); setFeedback(null)
    const response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null)
    const data = response ? await response.json().catch(() => null) as ApiErrorBody : null
    setPending(null)
    if (!response || !response.ok) {
      setFeedback({ tone: 'error', text: errorText(data, t('errors.generic')) })
      return false
    }
    return true
  }

  const upload = async (file: File) => {
    // disabled locks the file input on render; this refuses a change event that
    // arrives while a previous upload is still running.
    if (!shouldStartAction(pending)) return
    const check = validateVenuePhotoFile(file, photos.length)
    if (!check.ok) { setFeedback({ tone: 'error', text: t(`errors.${check.reason}`, { limit: VENUE_PHOTO_LIMIT, mb: VENUE_PHOTO_MAX_MB }) }); return }

    setPending('upload'); setFeedback(null)
    const objectPath = buildVenuePhotoPath(venueId)
    try {
      const blob = await toWebp(file)
      // Uploads go straight to the private bucket under the anon session: storage RLS
      // from SQL43 is what authorises them. No service role is ever used here.
      const supabase = createClient()
      const { error: uploadError } = await supabase.storage
        .from('venue-photos')
        .upload(objectPath, blob, { contentType: 'image/webp', upsert: false })
      if (uploadError) throw new UploadStepError('storage')

      const registered = await call('upload', `/api/venues/${venueId}/photos`, 'POST', { objectPath })
      if (!registered) {
        // The row was never created, so the orphan object must not stay behind.
        await supabase.storage.from('venue-photos').remove([objectPath])
        return
      }
      setFeedback({ tone: 'success', text: t('uploaded') })
      refresh()
    } catch (error) {
      setPending(null)
      setFeedback({ tone: 'error', text: t(`errors.${error instanceof UploadStepError ? error.step : 'generic'}`) })
    }
  }

  const setCover = async (photoId: string) => {
    if (!shouldStartAction(pending)) return
    if (await call(photoId, `/api/venues/${venueId}/photos/${photoId}`, 'PATCH', {})) {
      setFeedback({ tone: 'success', text: t('coverSet') }); refresh()
    }
  }

  const move = async (photoId: string, direction: 'up' | 'down') => {
    if (!shouldStartAction(pending)) return
    const photoIds = movePhoto(rows, photoId, direction)
    if (!photoIds) return
    if (await call(photoId, `/api/venues/${venueId}/photos`, 'PATCH', { photoIds })) {
      setFeedback({ tone: 'success', text: t('reordered') }); refresh()
    }
  }

  const remove = async (photoId: string) => {
    if (!shouldStartAction(pending)) return
    if (!window.confirm(t('confirmRemove'))) return
    if (await call(photoId, `/api/venues/${venueId}/photos/${photoId}`, 'DELETE')) {
      setFeedback({ tone: 'success', text: t('removed') }); refresh()
    }
  }

  return <div className="gp-stack vn-manager">
    {feedback && <p role="status" aria-live="polite" className={feedback.tone === 'error' ? 'gp-alert' : 'gp-ok'}>{feedback.text}</p>}

    <div className="gp-title-row">
      <span className="gp-muted">{t('count', { count: photos.length, limit: VENUE_PHOTO_LIMIT })}</span>
      <label aria-busy={add['aria-busy']} className="ui-btn ui-btn-ghost ui-btn-sm" style={{ opacity: add.disabled ? 0.5 : 1, cursor: add.disabled ? 'not-allowed' : 'pointer' }}>
        <ImagePlus aria-hidden size={16} /> {add.label}
        <input
          type="file"
          accept={VENUE_PHOTO_ACCEPT}
          disabled={add.disabled}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }}
          style={{ display: 'none' }}
        />
      </label>
    </div>

    {rows.length === 0
      ? <VenuePitchCover height={110} label={t('empty')} />
      : <div className="gp-stack">{rows.map((photo, index) => {
        const badge = moderationBadge(photo.moderation_status)
        const preview = previews[photo.id]
        // All four buttons share the photo id as their pending key, so whichever one the
        // owner pressed is the one that reads as busy.
        const busyFor = (copy: { idle: string; busy: string }, disabled = false) =>
          pendingButton({ pending, key: photo.id, ...copy, disabled })
        const up = busyFor(pendingCopy('move'), !photo.canMoveUp)
        const down = busyFor(pendingCopy('move'), !photo.canMoveDown)
        const cover = busyFor(pendingCopy('cover'))
        const del = busyFor(pendingCopy('remove'))
        const alt = previewAltText(venueName, index, photo.is_cover, altWords)
        return <article key={photo.id} className="vn-owned">
          <div style={{ position: 'relative', width: 78, height: 56, borderRadius: 7, overflow: 'hidden', background: '#0b2620', flex: '0 0 auto', display: 'grid', placeItems: 'center' }}>
            {preview?.status === 'ready'
              ? <Image src={preview.url} alt={alt} fill sizes="78px" style={{ objectFit: 'cover' }} unoptimized onError={() => setPreviews(current => ({ ...current, [photo.id]: { status: 'error', message: t('loadFailed') } }))} />
              : preview?.status === 'error'
                ? <span role="img" aria-label={t('loadFailedLabel', { message: preview.message ?? t('previewFailed') })} style={{ display: 'grid', placeItems: 'center', color: '#fecaca' }}><ImageOff size={18} /></span>
                : <span role="status" aria-label={t('loading', { alt })} style={{ display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,.6)' }}><Loader2 size={18} /></span>}
          </div>
          <div>
            <span style={{ display: 'inline-block', borderRadius: 99, padding: '3px 10px', fontSize: 13, fontWeight: 600, background: badge.background, color: badge.color }}>{t(`status.${photo.moderation_status}.label`)}</span>
            {photo.is_cover && <span style={{ marginLeft: 6, display: 'inline-flex', alignItems: 'center', gap: 3, borderRadius: 99, padding: '3px 10px', fontSize: 13, fontWeight: 600, background: '#E8F9EE', color: '#0B6B36' }}><Star size={10} /> {t('cover')}</span>}
            <p className="gp-muted">{t(`status.${photo.moderation_status}.hint`)}</p>
            {preview?.status === 'error' && <p className="gp-alert">{preview.message ?? t('previewFailed')}</p>}
          </div>
          <div className="vn-owned-tools">
            {/* These two are icon-only, so their accessible name is the aria-label and
                that is what has to change while the reorder is in flight. */}
            <button type="button" aria-busy={up['aria-busy']} disabled={up.disabled} onClick={() => void move(photo.id, 'up')} aria-label={up.isPending ? up.label : t('moveUp', { name: venueName })} className="ui-btn ui-btn-ghost ui-btn-sm" style={{ cursor: up.disabled ? 'not-allowed' : 'pointer' }}><ChevronUp aria-hidden size={16} /></button>
            <button type="button" aria-busy={down['aria-busy']} disabled={down.disabled} onClick={() => void move(photo.id, 'down')} aria-label={down.isPending ? down.label : t('moveDown', { name: venueName })} className="ui-btn ui-btn-ghost ui-btn-sm" style={{ cursor: down.disabled ? 'not-allowed' : 'pointer' }}><ChevronDown aria-hidden size={16} /></button>
            {photo.canSetCover && <button type="button" aria-busy={cover['aria-busy']} disabled={cover.disabled} onClick={() => void setCover(photo.id)} className="ui-btn ui-btn-ghost ui-btn-sm" style={{ cursor: cover.disabled ? 'not-allowed' : 'pointer' }}><Star aria-hidden size={16} /> {cover.label}</button>}
            <button type="button" aria-busy={del['aria-busy']} disabled={del.disabled} onClick={() => void remove(photo.id)} aria-label={del.isPending ? del.label : t('removeLabel')} className="ui-btn ui-btn-ghost ui-btn-sm is-danger" style={{ cursor: del.disabled ? 'not-allowed' : 'pointer' }}><Trash2 aria-hidden size={16} /> {del.label}</button>
          </div>
        </article>
      })}</div>}
  </div>
}
