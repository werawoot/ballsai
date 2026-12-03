import type { ApiErrorCode } from '@/lib/api-error'
// /admin/tournaments (sql/116, sql/117). The database pages and filters the queues; this words the
// small rules the page needs.

const DAY_MS = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type TournamentFilter = 'open' | 'closed' | 'all'
export type StuckKind = 'no_slip' | 'waiting' | 'rejected'
export const STUCK_KINDS: readonly StuckKind[] = ['no_slip', 'waiting', 'rejected']

// A row that has waited this many days or more is marked late. A choice of the page, not a rule of
// the system: the owner can change it here.
export const LATE_DAYS = 3

export type StuckRow = {
  team_id: string
  team_name: string | null
  tournament_id: string | null
  tournament_name: string | null
  organizer_name: string | null
  coach_name: string | null
  since: string
  amount: number | null
  rejection_reason: string | null
}

export function tournamentFilter(raw: string | undefined): TournamentFilter {
  return raw === 'open' || raw === 'closed' ? raw : 'all'
}

export function waitedDays(since: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS))
}

// The keyset of a queue page in the URL: "<since ISO>~<team id>". Anything else is the first page.
export function parseCursor(raw: string | undefined): { at: string; id: string } | null {
  if (!raw) return null
  const [at, id] = raw.split('~')
  return at && id && UUID.test(id) && !Number.isNaN(Date.parse(at)) ? { at: new Date(at).toISOString(), id } : null
}

export function cursorOf(row: Pick<StuckRow, 'since' | 'team_id'>): string {
  return `${new Date(row.since).toISOString()}~${row.team_id}`
}

// An admin decides a slip waiting on an organizer (owner, 3 Dec 2026; sql/118 admin_review_payment).
// The reason is required both ways: the admin sees only the slip, not the organizer's account.
export const SLIP_REVIEW_DECISIONS = ['confirm', 'reject'] as const
export type SlipReviewDecision = (typeof SLIP_REVIEW_DECISIONS)[number]
export const SLIP_REVIEW_REASON = { min: 3, max: 200 } as const
export type SlipReview = { paymentId: string; decision: SlipReviewDecision; reason: string }

// The decision, or 'reason' when only the reason is wrong (the page says what to fix), or null.
export function parseSlipReview(body: unknown): SlipReview | 'reason' | null {
  if (!body || typeof body !== 'object') return null
  const { paymentId, decision, reason } = body as Record<string, unknown>
  if (typeof paymentId !== 'string' || !UUID.test(paymentId)) return null
  if (!SLIP_REVIEW_DECISIONS.includes(decision as SlipReviewDecision)) return null
  const trimmed = typeof reason === 'string' ? reason.trim() : ''
  if (trimmed.length < SLIP_REVIEW_REASON.min || trimmed.length > SLIP_REVIEW_REASON.max) return 'reason'
  return { paymentId, decision: decision as SlipReviewDecision, reason: trimmed }
}

const SLIP_REVIEW_REFUSALS: Array<[string, ApiErrorCode, number]> = [
  ['ADMIN_REQUIRED', 'adminRequired', 403],
  ['PAYMENT_NOT_PENDING', 'slipNotWaiting', 409],
  ['TEAM_NOT_PENDING', 'teamStatusLocked', 409],
  ['PAYMENT_NOT_FOUND', 'paymentNotFound', 404],
  ['REASON_REQUIRED', 'slipReviewReasonRequired', 400],
]

export function slipReviewRpcError(error: { code?: string | null; message?: string | null }): { code: ApiErrorCode; status: number } | null {
  if (['PGRST202', '42883'].includes(error.code ?? '')) return { code: 'featureNotReady', status: 503 }
  const hit = SLIP_REVIEW_REFUSALS.find(([word]) => (error.message ?? '').includes(word))
  return hit ? { code: hit[1], status: hit[2] } : null
}
