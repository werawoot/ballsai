import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { parseSlipReview, slipReviewRpcError } from '@/lib/admin-tournaments'

// An admin decides a slip waiting on an organizer (owner, 3 Dec 2026: "ทำให้แอดมินยืนยันสลิปได้เลยครับ",
// "ยืนยัน/ปฏิเสธได้ + บันทึก"). Only through admin_review_payment (sql/118): admin only, a slip and team
// still waiting, a reason both ways, one audit entry per decision.

const boundary = vi.hoisted(() => ({ user: { id: 'admin-1' } as { id: string } | null, rpc: vi.fn(), allowed: true }))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: boundary.allowed, retryAfterSeconds: 30 }),
  checkUserRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
}))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: boundary.user } }) }, rpc: boundary.rpc }),
}))
vi.mock('@/lib/monitoring', () => ({ logServerError: () => {}, logServerEvent: () => {} }))

import { POST } from '@/app/api/admin/payments/route'

const PAYMENT = '6f0b7c1e-2a4d-4b8e-9c3f-1d2e3f4a5b6c'
const post = (body: unknown) => POST(new Request('http://localhost/api/admin/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))

beforeEach(() => {
  boundary.user = { id: 'admin-1' }
  boundary.allowed = true
  boundary.rpc.mockReset().mockResolvedValue({ data: 'confirmed', error: null })
})

describe('reading a decision', () => {
  it('takes a payment id, confirm or reject, and a reason of 3 to 200 characters, trimmed', () => {
    expect(parseSlipReview({ paymentId: PAYMENT, decision: 'confirm', reason: '  ตรวจยอดแล้ว  ' })).toEqual({ paymentId: PAYMENT, decision: 'confirm', reason: 'ตรวจยอดแล้ว' })
    expect(parseSlipReview({ paymentId: PAYMENT, decision: 'reject', reason: 'ยอดไม่ตรง' })).toMatchObject({ decision: 'reject' })
    expect(parseSlipReview({ paymentId: PAYMENT, decision: 'delete', reason: 'ตรวจยอดแล้ว' })).toBeNull()
    expect(parseSlipReview({ paymentId: 'not-a-uuid', decision: 'confirm', reason: 'ตรวจยอดแล้ว' })).toBeNull()
    expect(parseSlipReview({ paymentId: PAYMENT, decision: 'confirm', reason: 'ok' })).toBe('reason')
    expect(parseSlipReview({ paymentId: PAYMENT, decision: 'confirm', reason: 'ก'.repeat(201) })).toBe('reason')
    expect(parseSlipReview(null)).toBeNull()
  })
})

describe('POST /api/admin/payments', () => {
  it('decides through admin_review_payment with the trimmed reason', async () => {
    const response = await post({ paymentId: PAYMENT, decision: 'confirm', reason: ' ผู้จัดติดต่อไม่ได้ ตรวจยอดแล้ว ' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, status: 'confirmed' })
    expect(boundary.rpc).toHaveBeenCalledWith('admin_review_payment', { p_payment_id: PAYMENT, p_decision: 'confirm', p_reason: 'ผู้จัดติดต่อไม่ได้ ตรวจยอดแล้ว' })
  })
  it('asks for a reason, refuses a bad body, and asks a signed-out person to sign in', async () => {
    expect((await post({ paymentId: PAYMENT, decision: 'reject', reason: ' ' })).status).toBe(400)
    expect((await (await post({ paymentId: PAYMENT, decision: 'reject', reason: '' })).json()).code).toBe('slipReviewReasonRequired')
    expect((await post({ paymentId: PAYMENT, decision: 'approve', reason: 'ตรวจแล้ว' })).status).toBe(400)
    boundary.user = null
    expect((await post({ paymentId: PAYMENT, decision: 'confirm', reason: 'ตรวจแล้ว' })).status).toBe(401)
    expect(boundary.rpc).not.toHaveBeenCalled()
  })
  it('slows a flood', async () => {
    boundary.allowed = false
    expect((await post({ paymentId: PAYMENT, decision: 'confirm', reason: 'ตรวจแล้ว' })).status).toBe(429)
  })
  it('words each refusal of the database as a code', async () => {
    const refuse = async (message: string, code?: string) => {
      boundary.rpc.mockResolvedValueOnce({ data: null, error: { message, code } })
      const response = await post({ paymentId: PAYMENT, decision: 'confirm', reason: 'ตรวจแล้ว' })
      return [response.status, (await response.json()).code]
    }
    expect(await refuse('ADMIN_REQUIRED')).toEqual([403, 'adminRequired'])
    expect(await refuse('PAYMENT_NOT_PENDING')).toEqual([409, 'slipNotWaiting'])
    expect(await refuse('TEAM_NOT_PENDING')).toEqual([409, 'teamStatusLocked'])
    expect(await refuse('PAYMENT_NOT_FOUND')).toEqual([404, 'paymentNotFound'])
    expect(await refuse('REASON_REQUIRED')).toEqual([400, 'slipReviewReasonRequired'])
    expect(await refuse('not found', 'PGRST202')).toEqual([503, 'featureNotReady'])
    expect(await refuse('something else')).toEqual([400, 'requestInvalid'])
  })
})

describe('the words', () => {
  it('has the new refusals in both languages', () => {
    for (const messages of [th, en]) {
      expect(messages.apiErrors.slipReviewReasonRequired).toBeTruthy()
      expect(messages.apiErrors.slipNotWaiting).toBeTruthy()
    }
    expect(slipReviewRpcError({ message: 'x' })).toBeNull()
  })
})

describe('the page', () => {
  const page = readFileSync('app/admin/tournaments/page.tsx', 'utf8')
  const review = readFileSync('app/admin/tournaments/SlipReview.tsx', 'utf8')
  it('offers the decision only on the waiting queue, with the slip one tap away', () => {
    expect(page).toMatch(/queue\.kind === 'waiting'[\s\S]*<SlipReview/)
    expect(review).toContain('/api/payments/${paymentId}/slip')
    expect(review).toContain("'/api/admin/payments'")
  })
  it('needs a reason before either button works, and asks once more before deciding', () => {
    expect(review).toMatch(/disabled=\{[^}]*tooShort/)
    expect(review).toContain('window.confirm(')
  })
})

describe('sql/118 closes the old ways (owner, 3 Dec 2026: "ปิดด้วย", "แจ้งผู้จัด")', () => {
  const sql = readFileSync('sql/118-admin-slip-review-v1.sql', 'utf8')
  it('leaves no admin exception in the SQL105 functions, only the mark admin_review_payment sets', () => {
    expect(sql).not.toContain("v_role <> 'admin'")
    expect(sql.match(/current_setting\('app\.admin_review', true\) = v_payment\.id::text/g)?.length).toBe(2)
    expect(sql).toContain("perform set_config('app.admin_review', p_payment_id::text, true);")
  })
  it('takes the admin out of the payments update policy', () => {
    const policy = sql.slice(sql.indexOf('create policy "payments_update_organizer"'))
    expect(policy).not.toContain('is_admin')
  })
  it('tells the organizer, with the reason', () => {
    expect(sql).toMatch(/create_notification\(\s*v_organizer_id,\s*'team_status'/)
    expect(sql).toContain("'payment_admin_review:' || p_payment_id::text")
  })
})
