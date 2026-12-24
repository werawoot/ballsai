/**
 * Pure parts of the load test (T39), kept free of I/O so they can be tested: where it may
 * run, what each simulated user does, and how the results are judged.
 *
 * Owner's first target (29 Sep 2026): 200 simultaneous users for 10 minutes, passing when
 * the 95th percentile response is under 1.5 s and fewer than 1% of requests fail.
 */

export const STAGING_REF = 'vorpnkedpscsqhnrssrl'
export const PRODUCTION_REF = 'hivedzrwrrcnjrlirhtv'
// Web hosts that serve Production. A load test never goes there. doensai.com is the
// Production domain since 25 Oct 2026; ballsai-teal.vercel.app still serves it too.
export const PRODUCTION_HOSTS = ['ballsai-teal.vercel.app', 'doensai.com', 'www.doensai.com']

export const DEFAULTS = {
  users: 200,
  durationSeconds: 600,
  rampSeconds: 60,
  thinkMs: [1000, 3000],
  timeoutMs: 10000,
  p95Ms: 1500,
  maxErrorRate: 0.01,
  // /api/match-results allows 20 previews per 5 minutes per user; organizers stay under it.
  organizerPreviewsPerMinute: 3,
}

// Every Supabase project this text (a page or a JavaScript bundle) talks to.
export function findSupabaseRefs(text) {
  return [...new Set([...String(text).matchAll(/\b([a-z]{20})\.supabase\.co\b/g)].map(match => match[1]))]
}

// Refuses unless the target site is wired to Staging and the run was asked for.
export function assertLoadTarget({ targetUrl, refs, allow }) {
  let host
  try { host = new URL(targetUrl).host } catch { return 'set LOAD_TEST_URL to the Staging web address (https://…)' }
  if (PRODUCTION_HOSTS.includes(host)) return `refusing to load Production (${host})`
  if (refs.includes(PRODUCTION_REF)) return `refusing: ${host} talks to the Production database (${PRODUCTION_REF})`
  // A local build (for checking the script itself) never reaches Staging or Production.
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
  if (local && allow === 'local') return null
  if (!refs.includes(STAGING_REF)) return `refusing: could not confirm ${host} talks to Staging (${STAGING_REF}); found ${refs.join(', ') || 'no Supabase project'}`
  if (allow !== 'true') return 'set ALLOW_LOAD_TEST=true: this sends heavy traffic to the target site and its database'
  return null
}

// The public key this site's JavaScript sends to `ref`: a publishable key, or the older anon JWT
// that names the project. Never a service key: only role "anon" is accepted.
export function findPublicKey(text, ref) {
  for (const [jwt] of String(text).matchAll(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g)) {
    const claims = jwtClaims(jwt)
    if (claims?.ref === ref && claims.role === 'anon') return jwt
  }
  return String(text).match(/\bsb_publishable_[\w-]+/)?.[0] ?? null
}

function jwtClaims(jwt) {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')) } catch { return null }
}

/**
 * The test accounts in SIGNED_IN_COOKIE: one Cookie header a line. Each must be a session of `ref`
 * (its cookie is named after the project, so a Production session is never used) that outlives the
 * run: an expired one would be refreshed by many requests at once. Messages never contain a value.
 */
export function readAccounts(text, ref, neededUntilMs) {
  const accounts = [], problems = []
  const lines = String(text ?? '').split('\n').map(line => line.trim()).filter(Boolean)
  lines.forEach((cookie, index) => {
    const refuse = why => problems.push(`account ${index + 1}: ${why}`)
    const parts = cookie.split(/;\s*/).flatMap(pair => {
      const [, name, value] = pair.match(/^([^=]+)=(.*)$/) ?? []
      const chunk = name?.match(/^sb-(.+)-auth-token(?:\.(\d+))?$/)
      return chunk ? [{ ref: chunk[1], at: Number(chunk[2] ?? 0), value }] : []
    })
    if (!parts.length) return refuse('no sb-…-auth-token cookie')
    if (parts.some(part => part.ref !== ref)) return refuse(`not a session of ${ref}`)
    let session
    try {
      const joined = decodeURIComponent(parts.sort((a, b) => a.at - b.at).map(part => part.value).join(''))
      session = JSON.parse(joined.startsWith('base64-') ? Buffer.from(joined.slice(7), 'base64url').toString('utf8') : joined)
    } catch { return refuse('the cookie could not be read; copy it again') }
    if (!session?.access_token || !session.user?.id) return refuse('the cookie holds no session')
    if ((session.expires_at ?? 0) * 1000 < neededUntilMs) return refuse('the session ends before the test does; sign in again and copy a new cookie')
    accounts.push({ cookie, token: session.access_token, userId: session.user.id })
  })
  return { accounts, problems }
}

// The sessions one account can save: each active programme on today and the 6 days before (sql/63),
// less the days it has already trained, which would only ever answer "already saved".
export function saveSlots(enrollments, checkins, today) {
  const day = back => new Date(Date.parse(`${today}T00:00:00Z`) - back * 86400000).toISOString().slice(0, 10)
  return enrollments.flatMap(item => [0, 1, 2, 3, 4, 5, 6].map(back => ({ enrollmentId: item.id, date: day(back) })))
    .filter(slot => !checkins.some(row => row.enrollment_id === slot.enrollmentId && row.session_date === slot.date))
}

// Picks a scenario by weight; random is a number in [0, 1).
export function pickScenario(scenarios, random) {
  const total = scenarios.reduce((sum, item) => sum + item.weight, 0)
  let point = random * total
  for (const scenario of scenarios) {
    if (point < scenario.weight) return scenario
    point -= scenario.weight
  }
  return scenarios[scenarios.length - 1]
}

// A sample is { route, ms, status, location?, signedIn?, stays?, repeatOk?, error? }. A signed-in page that
// sends the user to /login means the session was not accepted, which is a failure, not a
// fast success. A training page (stays) must answer itself: any redirect means the account has no
// programme to show. Saving a session twice answers 409, which the app counts as saved (repeatOk).
export function classify(sample) {
  if (sample.status === 429) return 'rate_limited'
  if (sample.error || !sample.status) return 'error'
  if (sample.signedIn && sample.status >= 300 && sample.status < 400 && /^\/login/.test(sample.location ?? '')) return 'error'
  if (sample.stays && sample.status >= 300 && sample.status < 400) return 'error'
  if (sample.repeatOk && sample.status === 409) return 'ok'
  return sample.status < 400 ? 'ok' : 'error'
}

// What went wrong, in words that never carry a header or a cookie: Node puts the whole value of a
// malformed header in error.message.
export const errorName = error => error?.name === 'TimeoutError' ? 'timeout' : String(error?.cause?.code ?? error?.name ?? 'error')

// Nearest-rank percentile of already-collected values.
export function percentile(values, p) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)]
}

function stats(samples) {
  const ms = samples.map(sample => sample.ms)
  const kinds = samples.map(classify)
  return {
    requests: samples.length,
    errors: kinds.filter(kind => kind === 'error').length,
    rateLimited: kinds.filter(kind => kind === 'rate_limited').length,
    p50: percentile(ms, 50),
    p95: percentile(ms, 95),
    p99: percentile(ms, 99),
    max: ms.length ? Math.max(...ms) : 0,
  }
}

export function summarize(samples) {
  const byRoute = {}
  for (const sample of samples) (byRoute[sample.route] ??= []).push(sample)
  return {
    overall: stats(samples),
    routes: Object.fromEntries(Object.entries(byRoute).map(([route, items]) => [route, stats(items)])),
  }
}

// `saves` counts sessions really saved, repeats, and rows that could not be deleted (null when nobody
// trained): a run that saved nothing, or left rows behind, is not a pass.
// PASS only with every scenario run and both thresholds met. A skipped scenario can never
// count as a pass: it reports PARTIAL.
/** @param {{ saved: number, already: number, left: number } | null} [saves] */
export function judge(summary, thresholds, skipped, saves = null) {
  const { requests, errors, rateLimited, p95 } = summary.overall
  const errorRate = requests ? errors / requests : 1
  const limitedRate = requests ? rateLimited / requests : 0
  const reasons = []
  if (!requests) reasons.push('no requests completed')
  if (p95 > thresholds.p95Ms) reasons.push(`p95 ${p95} ms > ${thresholds.p95Ms} ms`)
  if (errorRate > thresholds.maxErrorRate) reasons.push(`errors ${(errorRate * 100).toFixed(2)}% > ${thresholds.maxErrorRate * 100}%`)
  if (limitedRate > thresholds.maxErrorRate) reasons.push(`rate-limited ${(limitedRate * 100).toFixed(2)}% > ${thresholds.maxErrorRate * 100}%`)
  if (saves && !saves.saved) reasons.push('no training session was saved, so saving was not measured')
  if (saves?.left) reasons.push(`${saves.left} test session(s) could not be deleted from the test account`)
  const verdict = reasons.length ? 'FAIL' : skipped.length ? 'PARTIAL' : 'PASS'
  if (verdict === 'PARTIAL') reasons.push(`scenario(s) not run: ${skipped.join(', ')}`)
  return { verdict, errorRate, limitedRate, reasons }
}
