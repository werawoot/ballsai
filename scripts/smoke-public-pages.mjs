/**
 * Read-only public-page smoke test.
 *
 * Run against local development by default, or set BASE_URL to a preview or
 * production deployment URL. No authentication and no database writes occur.
 * Every answer must also carry the security headers of next.config.js (T73).
 */
import nextConfig from '../next.config.js'

const baseUrl = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')

const [{ headers: securityHeaders }] = await nextConfig.headers()

const checks = [
  { path: '/', status: 200, text: 'DOENSAI.com' },
  { path: '/athletes', status: 200, text: 'นักกีฬา' },
  { path: '/ranking', status: 200, text: 'อันดับ' },
  { path: '/tournaments', status: 200, text: 'รายการแข่ง' },
  { path: '/privacy', status: 200, text: 'นโยบายความเป็นส่วนตัว' },
  { path: '/terms', status: 200, text: 'ข้อกำหนดการใช้งาน' },
  { path: '/not-a-real-page', status: 404, text: 'DOENSAI.COM' },
  // The uptime monitor's URL (T30): the app and its database answer.
  { path: '/api/health', status: 200, text: '"status":"ok"' },
]

let failed = false

for (const check of checks) {
  try {
    const response = await fetch(`${baseUrl}${check.path}`, { redirect: 'manual' })
    const body = await response.text()
    const missing = securityHeaders.filter(({ key, value }) => response.headers.get(key) !== value).map(({ key }) => key)
    const passed = response.status === check.status && body.includes(check.text) && missing.length === 0
    console.log(`${passed ? 'PASS' : 'FAIL'} ${check.path}: HTTP ${response.status}`)
    if (!passed) {
      console.log(`  expected HTTP ${check.status} and text: ${check.text}${missing.length ? `; headers missing or different: ${missing.join(', ')}` : ''}`)
      failed = true
    }
  } catch (error) {
    console.log(`FAIL ${check.path}: ${error instanceof Error ? error.message : String(error)}`)
    failed = true
  }
}

if (failed) process.exit(1)
console.log(`Public smoke test passed for ${baseUrl}`)
