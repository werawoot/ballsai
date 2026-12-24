import { describe, expect, it } from 'vitest'
import {
  DEFAULTS, assertLoadTarget, classify, errorName, findPublicKey, findSupabaseRefs, judge, percentile, pickScenario, readAccounts, saveSlots, summarize,
} from '../scripts/load-plan.mjs'

// T39: a load test against the web app, 200 simultaneous users by default, passing when
// p95 < 1.5 s and errors < 1% (owner, 29 Sep). It must never point that load at
// Production: the site's own JavaScript names the Supabase project it talks to, and the
// script refuses unless that is Staging.

const STAGING = 'vorpnkedpscsqhnrssrl'
const PRODUCTION = 'hivedzrwrrcnjrlirhtv'

describe('where the load test may run', () => {
  const ok = { targetUrl: 'https://ballsai-git-staging.vercel.app', refs: [STAGING], allow: 'true' }

  it('runs against a site wired to Staging, when asked', () => {
    expect(assertLoadTarget(ok)).toBeNull()
  })

  it('refuses the Production site, a site wired to Production, or an unknown database', () => {
    expect(assertLoadTarget({ ...ok, targetUrl: 'https://ballsai-teal.vercel.app' })).toMatch(/Production/)
    expect(assertLoadTarget({ ...ok, targetUrl: 'https://doensai.com' })).toMatch(/Production/)
    expect(assertLoadTarget({ ...ok, targetUrl: 'https://www.doensai.com/' })).toMatch(/Production/)
    expect(assertLoadTarget({ ...ok, refs: [PRODUCTION] })).toMatch(/Production/)
    expect(assertLoadTarget({ ...ok, refs: [STAGING, PRODUCTION] })).toMatch(/Production/)
    expect(assertLoadTarget({ ...ok, refs: [] })).toMatch(/Staging/)
  })

  it('needs a URL and an explicit yes', () => {
    expect(assertLoadTarget({ ...ok, targetUrl: '' })).toMatch(/LOAD_TEST_URL/)
    expect(assertLoadTarget({ ...ok, targetUrl: 'not a url' })).toMatch(/LOAD_TEST_URL/)
    expect(assertLoadTarget({ ...ok, allow: undefined })).toMatch(/ALLOW_LOAD_TEST=true/)
  })

  it('allows a local build only on localhost with ALLOW_LOAD_TEST=local', () => {
    expect(assertLoadTarget({ targetUrl: 'http://localhost:3000', refs: [], allow: 'local' })).toBeNull()
    expect(assertLoadTarget({ targetUrl: 'http://127.0.0.1:3000', refs: [], allow: 'local' })).toBeNull()
    expect(assertLoadTarget({ targetUrl: 'http://localhost:3000', refs: [PRODUCTION], allow: 'local' })).toMatch(/Production/)
    expect(assertLoadTarget({ targetUrl: 'https://ballsai-git-staging.vercel.app', refs: [], allow: 'local' })).toMatch(/Staging/)
    expect(assertLoadTarget({ ...ok, allow: 'local' })).toMatch(/ALLOW_LOAD_TEST=true/)
  })

  it('finds the Supabase project a bundle talks to', () => {
    const chunk = `const u="https://${STAGING}.supabase.co",k="x";fetch("https://${STAGING}.supabase.co/rest/v1")`
    expect(findSupabaseRefs(chunk)).toEqual([STAGING])
    expect(findSupabaseRefs('no database here')).toEqual([])
  })
})

describe('what each user does', () => {
  const scenarios = [{ name: 'public', weight: 70 }, { name: 'signed-in', weight: 25 }, { name: 'organizer', weight: 5 }]

  it('picks scenarios by weight', () => {
    expect(pickScenario(scenarios, 0).name).toBe('public')
    expect(pickScenario(scenarios, 0.699).name).toBe('public')
    expect(pickScenario(scenarios, 0.7).name).toBe('signed-in')
    expect(pickScenario(scenarios, 0.949).name).toBe('signed-in')
    expect(pickScenario(scenarios, 0.95).name).toBe('organizer')
    expect(pickScenario(scenarios, 0.9999).name).toBe('organizer')
  })

  it('keeps the owner\'s defaults', () => {
    expect(DEFAULTS).toMatchObject({ users: 200, p95Ms: 1500, maxErrorRate: 0.01 })
  })
})

describe('counting and judging', () => {
  it('counts a server error, a timeout and a bounce to login as errors; 429 on its own', () => {
    expect(classify({ status: 200 })).toBe('ok')
    expect(classify({ status: 307, location: '/tournaments' })).toBe('ok')
    expect(classify({ status: 307, location: '/login?next=%2Fprofile', signedIn: true })).toBe('error')
    expect(classify({ status: 404 })).toBe('error')
    expect(classify({ status: 503 })).toBe('error')
    expect(classify({ status: 0, error: 'timeout' })).toBe('error')
    expect(classify({ status: 429 })).toBe('rate_limited')
  })

  it('computes nearest-rank percentiles', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(percentile(values, 50)).toBe(50)
    expect(percentile(values, 95)).toBe(95)
    expect(percentile(values, 99)).toBe(99)
    expect(percentile([], 95)).toBe(0)
  })

  it('summarizes per route and overall', () => {
    const samples = [
      ...Array.from({ length: 98 }, (_, i) => ({ route: '/ranking', ms: 100 + i, status: 200 })),
      { route: '/ranking', ms: 5000, status: 503 },
      { route: '/profile', ms: 300, status: 429 },
    ]
    const summary = summarize(samples)
    expect(summary.overall).toMatchObject({ requests: 100, errors: 1, rateLimited: 1 })
    expect(summary.routes['/ranking']).toMatchObject({ requests: 99, errors: 1 })
    // 100..197, then 300 and 5000: the 95th smallest of 100 is 194.
    expect(summary.overall.p95).toBe(194)
  })

  it('passes, fails or reports partial, never passing with a scenario skipped', () => {
    const good = summarize(Array.from({ length: 200 }, () => ({ route: '/', ms: 400, status: 200 })))
    expect(judge(good, DEFAULTS, []).verdict).toBe('PASS')
    expect(judge(good, DEFAULTS, ['signed-in']).verdict).toBe('PARTIAL')
    const slow = summarize(Array.from({ length: 200 }, () => ({ route: '/', ms: 1600, status: 200 })))
    expect(judge(slow, DEFAULTS, []).verdict).toBe('FAIL')
    const erroring = summarize([...Array.from({ length: 97 }, () => ({ route: '/', ms: 100, status: 200 })), ...Array.from({ length: 3 }, () => ({ route: '/', ms: 100, status: 500 }))])
    expect(judge(erroring, DEFAULTS, []).verdict).toBe('FAIL')
    expect(judge(summarize([]), DEFAULTS, []).verdict).toBe('FAIL')
  })
})

describe('athletes who train', () => {
  const later = Date.now() + 600_000
  const session = (over = {}) => ({ access_token: 'token-1', expires_at: Math.floor(later / 1000) + 60, user: { id: 'user-1' }, ...over })
  const cookie = (ref: string, value: object) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(value)).toString('base64url')}`
  const jwt = (claims: object) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.c2ln`

  it('reads a Staging session, in one cookie or in parts, one account a line', () => {
    const whole = cookie(STAGING, session())
    const value = whole.split('=')[1]
    const parts = `sb-${STAGING}-auth-token.1=${value.slice(20)}; NEXT_LOCALE=th; sb-${STAGING}-auth-token.0=${value.slice(0, 20)}`
    const { accounts, problems } = readAccounts(`${whole}\n\n${parts}`, STAGING, later)
    expect(problems).toEqual([])
    expect(accounts.map(account => [account.token, account.userId])).toEqual([['token-1', 'user-1'], ['token-1', 'user-1']])
  })

  it('refuses a Production session, one that ends too soon, and junk, without printing any value', () => {
    const text = [cookie(PRODUCTION, session()), cookie(STAGING, session({ expires_at: 1 })), `sb-${STAGING}-auth-token=base64-secretjunk`, 'a=b'].join('\n')
    const { accounts, problems } = readAccounts(text, STAGING, later)
    expect(accounts).toEqual([])
    expect(problems).toHaveLength(4)
    expect(problems.join()).not.toMatch(/token-1|secretjunk/)
    expect(readAccounts(undefined, STAGING, later)).toEqual({ accounts: [], problems: [] })
  })

  it('takes only the public key of the project', () => {
    const anon = jwt({ ref: STAGING, role: 'anon' })
    expect(findPublicKey(`k="${jwt({ ref: STAGING, role: 'service_role' })}",p="${jwt({ ref: PRODUCTION, role: 'anon' })}",a="${anon}"`, STAGING)).toBe(anon)
    expect(findPublicKey('k="sb_publishable_abc-1"', STAGING)).toBe('sb_publishable_abc-1')
    expect(findPublicKey('nothing', STAGING)).toBeNull()
  })

  it('saves on the 7 days the database accepts, less the ones already trained', () => {
    const slots = saveSlots([{ id: 'e' }, { id: 'f' }], [{ enrollment_id: 'e', session_date: '2027-01-02' }], '2027-01-02')
    expect(slots).toHaveLength(13)
    expect(slots[0]).toEqual({ enrollmentId: 'e', date: '2027-01-01' })
    expect(slots.at(-1)).toEqual({ enrollmentId: 'f', date: '2026-12-27' })
  })

  it('does not pass when nothing was saved or rows were left behind', () => {
    const good = summarize(Array.from({ length: 200 }, () => ({ route: '/today', ms: 400, status: 200 })))
    expect(judge(good, DEFAULTS, [], { saved: 9, already: 3, left: 0 }).verdict).toBe('PASS')
    expect(judge(good, DEFAULTS, [], { saved: 0, already: 12, left: 0 }).verdict).toBe('FAIL')
    expect(judge(good, DEFAULTS, [], { saved: 9, already: 0, left: 1 }).reasons.join()).toMatch(/could not be deleted/)
  })

  it('never puts a cookie in an error name', () => {
    let caught: unknown
    try { new Headers({ cookie: 'secret-cookie\nx' }) } catch (error) { caught = error }
    expect(errorName(caught)).toBe('TypeError')
    expect(errorName(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }))).toBe('ECONNRESET')
  })

  it('counts a training page that sends the person elsewhere as an error, and a repeated save as saved', () => {
    expect(classify({ status: 307, location: '/training', stays: true })).toBe('error')
    expect(classify({ status: 409, repeatOk: true })).toBe('ok')
    expect(classify({ status: 409 })).toBe('error')
    expect(classify({ status: 403, repeatOk: true })).toBe('error')
  })
})
