import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { PRIVACY_VERSION, TERMS_PARAM, TERMS_VERSION, acceptedNow, recordTerms } from '@/lib/terms-version'

// Who accepted which words, and when (owner, 2 Jan 2027; sql/144). The versions are the dates printed on the two pages.
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const thaiDay = (iso: string) => new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))

describe('the versions', () => {
  it('are the dates the two pages show', () => {
    expect(readFileSync('app/terms/page.tsx', 'utf8')).toContain(`ปรับปรุง ${thaiDay(TERMS_VERSION)}`)
    expect(th.privacyNotice.intro).toContain(thaiDay(PRIVACY_VERSION))
  })

  // These fail when a word of either page changes. Then, with the owner's approved text: give the page its new date, put that
  // date in lib/terms-version.ts, and only after that the new hash here. Otherwise the record would name words nobody was shown.
  it('name exactly these words', () => {
    const terms = [...readFileSync('app/terms/page.tsx', 'utf8').matchAll(/[\u0E00-\u0E7F][^'<]*/g)].map(match => match[0]).join('\n')
    expect({ terms: hash(terms), privacy: hash(JSON.stringify([th.privacyNotice, en.privacyNotice])) }).toEqual({ terms: 'a4a4a0db9fbb5371', privacy: '9bf389c8de05de27' })
  })
})

describe('recording it', () => {
  it('sends the two versions, once more if the first did not arrive, and never stops a sign-in', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ error: { code: '' } }).mockResolvedValue({ error: null })
    await recordTerms({ rpc } as never)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(rpc).toHaveBeenLastCalledWith('accept_terms', { p_terms: TERMS_VERSION, p_privacy: PRIVACY_VERSION })
    await expect(recordTerms({ rpc: vi.fn().mockRejectedValue(new Error('offline')) } as never)).resolves.toBeUndefined()
  })

  it('is not asked again where SQL144 is not applied yet', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: { code: 'PGRST202' } })
    await recordTerms({ rpc } as never)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('waits three seconds at most for a database that does not answer', async () => {
    vi.useFakeTimers()
    try {
      const done = vi.fn(), waiting = recordTerms({ rpc: () => new Promise(() => {}) } as never).then(done)
      await vi.advanceTimersByTimeAsync(2900)
      expect(done).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)
      await waiting
      expect(done).toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })

  it('counts on the way back from Google only for the words shown now', () => {
    expect([TERMS_PARAM, '2026-01-01_2026-01-01', '', null].map(acceptedNow)).toEqual([true, false, false, false])
  })
})

const boundary = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ error: null })), exchange: vi.fn(async () => ({ error: null as null | { message: string } })) }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { exchangeCodeForSession: boundary.exchange }, rpc: boundary.rpc }) }))
import { GET } from '@/app/auth/callback/route'

describe('/auth/callback', () => {
  const back = async (query: string) => { boundary.rpc.mockClear(); const answer = await GET(new Request(`https://x.test/auth/callback?${query}`)); return answer.headers.get('location') }

  it('records the box ticked before leaving for Google or Facebook, then goes on', async () => {
    expect(await back(`next=/today&code=abc&terms=${TERMS_PARAM}`)).toBe('https://x.test/welcome?next=%2Ftoday')
    expect(boundary.rpc).toHaveBeenCalledWith('accept_terms', { p_terms: TERMS_VERSION, p_privacy: PRIVACY_VERSION })
  })

  it('records nothing without the box, without a code, or when the sign-in failed', async () => {
    await back('next=/today&code=abc'); expect(boundary.rpc).not.toHaveBeenCalled()
    await back(`next=/today&terms=${TERMS_PARAM}`); expect(boundary.rpc).not.toHaveBeenCalled()
    boundary.exchange.mockResolvedValueOnce({ error: { message: 'bad code' } })
    await back(`next=/today&code=abc&terms=${TERMS_PARAM}`); expect(boundary.rpc).not.toHaveBeenCalled()
  })
})

describe('the sign-in page', () => {
  const panel = readFileSync('app/login/LoginPanel.tsx', 'utf8')
  it('sends the version with every way in that shows the box, and not with the administrator form', () => {
    expect(panel).toContain('&terms=${TERMS_PARAM}')
    const verify = panel.slice(panel.indexOf('const verifyOtp'), panel.indexOf('const adminLogin'))
    expect(verify).toContain('recordTerms(client)')
    expect(panel.slice(panel.indexOf('const adminLogin'), panel.indexOf('const go ='))).not.toContain('recordTerms')
  })
})
