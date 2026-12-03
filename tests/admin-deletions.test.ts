import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { daysWaiting, deletionRpcError, maskEmail } from '@/lib/account-deletion'

// /admin/deletions (owner, 2 Dec 2026): the PDPA deletion queue. An admin closes a request only
// through complete_account_deletion_request (sql/111), which is audited and refuses a request
// whose athlete data is still there; then removes the sign-in account in Supabase Auth by hand.
// Emails show partly hidden (owner: "ค้นด้วยอีเมลเต็ม แสดงแบบปิดบางส่วน").

const boundary = vi.hoisted(() => ({ user: { id: 'admin-1' } as { id: string } | null, rpc: vi.fn(), allowed: true }))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: boundary.allowed, retryAfterSeconds: 30 }),
  checkUserRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
}))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: boundary.user } }) }, rpc: boundary.rpc }),
}))
vi.mock('@/lib/monitoring', () => ({ logServerError: () => {}, logServerEvent: () => {} }))

import { POST } from '@/app/api/admin/deletions/route'

const post = (body: unknown) => POST(new Request('http://localhost/api/admin/deletions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))

beforeEach(() => {
  boundary.user = { id: 'admin-1' }
  boundary.allowed = true
  boundary.rpc.mockReset().mockResolvedValue({ data: { userId: 'u1' }, error: null })
})

describe('the email on the admin page', () => {
  it('keeps the first letter and the domain, and hides the rest', () => {
    expect(maskEmail('somchai.dee@example.com')).toBe('s***@example.com')
    expect(maskEmail('a@b.co')).toBe('a***@b.co')
    expect(maskEmail(null)).toBe('')
    expect(maskEmail('not-an-email')).toBe('***')
  })
})

describe('how long a request has waited', () => {
  it('counts whole days', () => {
    expect(daysWaiting('2026-12-01T00:00:00Z', new Date('2026-12-02T12:00:00Z'))).toBe(1)
    expect(daysWaiting('2026-12-02T11:00:00Z', new Date('2026-12-02T12:00:00Z'))).toBe(0)
  })
})

describe('POST /api/admin/deletions', () => {
  it('closes a request through complete_account_deletion_request', async () => {
    const response = await post({ requestId: 42 })
    expect(response.status).toBe(200)
    expect(boundary.rpc).toHaveBeenCalledWith('complete_account_deletion_request', { p_request_id: 42 })
  })

  it.each([[{}], [{ requestId: 'x' }], [{ requestId: -1 }], [{ requestId: 1.5 }]])('refuses a request id that is not a positive whole number (%j)', async body => {
    const response = await post(body)
    expect(response.status).toBe(400)
    expect(boundary.rpc).not.toHaveBeenCalled()
  })

  it('asks a signed-out person to sign in, and slows a flood', async () => {
    boundary.user = null
    expect((await post({ requestId: 1 })).status).toBe(401)
    boundary.user = { id: 'admin-1' }
    boundary.allowed = false
    expect((await post({ requestId: 1 })).status).toBe(429)
  })

  it.each([
    ['ADMIN_REQUIRED', 'adminRequired', 403],
    ['REQUEST_NOT_FOUND', 'deletionNotFound', 404],
    ['ALREADY_COMPLETED', 'deletionAlreadyCompleted', 409],
    ['DATA_NOT_ERASED', 'deletionDataNotErased', 409],
    ['FILES_NOT_ERASED', 'deletionFilesNotErased', 409],
  ])('answers %s with %s, never the database text', async (raised, code, status) => {
    boundary.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: raised } })
    const response = await post({ requestId: 7 })
    expect(response.status).toBe(status)
    const body = await response.json()
    expect(body.code).toBe(code)
    expect(JSON.stringify(body)).not.toContain(raised)
  })

  it('answers 503 featureNotReady before sql/111', async () => {
    boundary.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })
    expect((await (await post({ requestId: 7 })).json()).code).toBe('featureNotReady')
  })

  it.each(['deletionNotFound', 'deletionAlreadyCompleted', 'deletionDataNotErased', 'deletionFilesNotErased'])('%s has Thai and English text', code => {
    expect(th.apiErrors[code as keyof typeof th.apiErrors]).toBeTruthy()
    expect(en.apiErrors[code as keyof typeof en.apiErrors]).toBeTruthy()
  })
})

describe('the rpc refusals', () => {
  it('ignores an error it does not know', () => {
    expect(deletionRpcError({ message: 'something else' })).toBeNull()
  })
})

describe('finding the queue', () => {
  const read = (path: string) => readFileSync(path, 'utf8')
  it('is linked from the Command Center count and the admin menu', () => {
    expect(read('app/admin/operations/page.tsx')).toContain('title="คำขอลบข้อมูล" count={n(deletions)} detail={late ? `เกิน ${DELETION_LATE_DAYS} วัน ${late} รายการ · ปิดคำขอแล้วระบบลบบัญชีให้เอง` : "ปิดคำขอแล้วระบบลบบัญชีให้เอง"} href="/admin/deletions"')
    expect(read('app/admin/_components/AdminNavigation.tsx')).toContain("href: '/admin/deletions'")
  })
})

describe('finding one person\'s request', () => {
  it('filters by account id from /admin/users, never by an email in the URL (review, 2 Dec 2026)', () => {
    const page = readFileSync('app/admin/deletions/page.tsx', 'utf8')
    expect(page).toContain("query.eq('user_id', user)")
    expect(page).not.toMatch(/searchParams\.q\b/)
    expect(page).toContain("params={{ cpage: searchParams.cpage ?? '', user }}")
  })
})

// T68 (owner, 3 Dec 2026: "แอดมินปิดคำขอ = ลบทันที", "ปิดการเข้าระบบ + ลบชื่อ/อีเมล"): closing a request
// removes the sign-in account in the same step (sql/119); an account others' records point to is
// locked and stripped of name and email instead. No step in Supabase by hand any more.
describe('closing removes the account (sql/119)', () => {
  it('tells the page whether the account was deleted or locked', async () => {
    boundary.rpc.mockResolvedValueOnce({ data: { userId: 'u1', outcome: 'locked' }, error: null })
    expect(await (await post({ requestId: 7 })).json()).toEqual({ ok: true, outcome: 'locked' })
    boundary.rpc.mockResolvedValueOnce({ data: { userId: 'u1', outcome: 'deleted' }, error: null })
    expect(await (await post({ requestId: 8 })).json()).toEqual({ ok: true, outcome: 'deleted' })
  })
  it('words the refusal of an admin closing their own request', () => {
    expect(deletionRpcError({ message: 'OWN_ACCOUNT' })).toEqual({ code: 'deletionOwnAccount', status: 403 })
    for (const messages of [th, en]) expect(messages.apiErrors.deletionOwnAccount).toBeTruthy()
  })
  it('no longer sends the admin to Supabase to delete the account by hand', () => {
    for (const messages of [th, en]) {
      const words = JSON.stringify(messages.adminDeletions)
      expect(words).not.toMatch(/Authentication › Users|Delete user/)
    }
  })
  it('asks once more before closing, because it cannot be undone, and marks a request waiting long', () => {
    const queue = readFileSync('app/admin/deletions/DeletionQueue.tsx', 'utf8')
    expect(queue).toContain('window.confirm(')
    expect(queue).toMatch(/DELETION_LATE_DAYS/)
  })
})
