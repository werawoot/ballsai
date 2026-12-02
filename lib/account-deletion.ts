import type { ApiErrorCode } from '@/lib/api-error'

// The PDPA deletion queue at /admin/deletions (sql/111). The database decides who may close a
// request and when; this module words its refusals and shows an email partly hidden (owner,
// 2 Dec 2026: an admin finds an account by its full email but does not see everyone's).

const DAY_MS = 86_400_000

export function maskEmail(email: string | null | undefined): string {
  if (!email) return ''
  const at = email.lastIndexOf('@')
  if (at < 1 || at === email.length - 1) return '***'
  return `${email[0]}***${email.slice(at)}`
}

// The admin finds one request by the full email (owner, 2 Dec 2026), typed as it is; anything that
// is not one address is no search. Case does not matter; LIKE wildcards are escaped.
export function emailSearch(raw: string | undefined): string | null {
  const email = (raw ?? '').trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email.replace(/[\\%_]/g, char => `\\${char}`)
}

export function daysWaiting(requestedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(requestedAt).getTime()) / DAY_MS))
}

const REFUSALS: Array<[string, ApiErrorCode, number]> = [
  ['ADMIN_REQUIRED', 'adminRequired', 403],
  ['REQUEST_NOT_FOUND', 'deletionNotFound', 404],
  ['ALREADY_COMPLETED', 'deletionAlreadyCompleted', 409],
  ['DATA_NOT_ERASED', 'deletionDataNotErased', 409],
  ['FILES_NOT_ERASED', 'deletionFilesNotErased', 409],
]

export function deletionRpcError(error: { code?: string | null; message?: string | null }): { code: ApiErrorCode; status: number } | null {
  if (['PGRST202', '42883'].includes(error.code ?? '')) return { code: 'featureNotReady', status: 503 }
  const message = error.message ?? ''
  const hit = REFUSALS.find(([word]) => message.includes(word))
  return hit ? { code: hit[1], status: hit[2] } : null
}
