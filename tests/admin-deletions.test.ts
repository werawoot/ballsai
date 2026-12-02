import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { daysWaiting, deletionRpcError, emailSearch, maskEmail } from '@/lib/account-deletion'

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
    expect(maskEmail('topkung72@gmail.com')).toBe('t***@gmail.com')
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
    expect(read('app/admin/operations/page.tsx')).toContain('title="คำขอลบข้อมูล" count={n(deletions)} detail="ต้องปิด Auth account เป็นขั้นตอนสุดท้าย" href="/admin/deletions"')
    expect(read('app/admin/_components/AdminNavigation.tsx')).toContain("href: '/admin/deletions'")
  })
})

describe('finding one request by its full email', () => {
  it('takes a whole address as it is typed, and escapes LIKE wildcards', () => {
    expect(emailSearch('  Name@Gmail.com ')).toBe('Name@Gmail.com')
    expect(emailSearch('a_b%c@x.co')).toBe('a\\_b\\%c@x.co')
  })
  it('is no search for anything that is not one address', () => {
    for (const typed of [undefined, '', 'gmail.com', '@gmail.com', 'name@', 'a b@x.co', `${'a'.repeat(250)}@x.co`]) expect(emailSearch(typed)).toBeNull()
  })
  it('keeps the search on both lists\' next pages', () => {
    const page = readFileSync('app/admin/deletions/page.tsx', 'utf8')
    expect(page).toContain("params={{ cpage: searchParams.cpage ?? '', q: typed }}")
    expect(page).toContain("params={{ page: searchParams.page ?? '', q: typed }}")
  })
})
