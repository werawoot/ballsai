// The way from "sign up" to a first programme (owner, 24 Dec 2026): no role or sport to choose, and
// confirming the schedule makes the athlete profile. The sign-in itself (Google, an emailed code) is
// outside the mock, so the flow starts where it ends: /welcome?next=… with a new session.
import { E2E_ADMIN, E2E_GUARDIAN, E2E_NEW } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const page = await h.signedIn(E2E_NEW)
const next = '/welcome?next=' + encodeURIComponent('/training/u10-foundation-01/start')
const mine = table => state.tables[table].filter(row => (row.athlete_id ?? row.user_id) === E2E_NEW)
const me = () => state.tables.profiles.find(row => row.id === E2E_NEW)

await step('a new account lands on the schedule, and looking makes nobody an athlete', async () => {
  await go(next)
  expect(new URL(page.url()).pathname === '/training/u10-foundation-01/start', page.url())
  await visible('ซ้อมวันไหนบ้าง?')
  await visible('ไม่ใช่นักกีฬา? เลือกบทบาทอื่น')
  await audit('/start (new account)')
  expect(mine('athlete_profiles').length === 0 && me().onboarding_persona === null, 'saved before confirming')
})

await step('a failed save says so, and pressing again makes one profile and one programme', async () => {
  for (const index of [0, 3]) await tap(page.locator('.tr-days button').nth(index))
  await visible('ใส่วันเกิดก่อน')
  expect(await page.locator('button.ui-btn-primary').isDisabled(), 'confirmed without a birth date')
  await page.locator('#tr-birth-date').fill('1990-05-01')
  await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}signup-start.png`, fullPage: true })
  let refused = 0
  await page.route('**/rest/v1/training_enrollments*', route => route.request().method() === 'POST' && refused++ === 0 ? route.fulfill({ status: 500, json: { code: 'XX000', message: 'boom' } }) : route.fallback())
  await tap(page.locator('button.ui-btn-primary'))
  await page.locator('.tr-error').waitFor()
  await tap(page.locator('button.ui-btn-primary'))
  await page.waitForURL('**/session')
  expect(mine('athlete_profiles').length === 1 && mine('training_enrollments').length === 1, 'not exactly one of each')
  const profile = mine('athlete_profiles')[0]
  expect(!profile.is_public && profile.birth_date === '1990-05-01' && profile.display_name === '', JSON.stringify(profile))
  expect(me().onboarding_persona === 'athlete' && me().onboarding_completed_at, JSON.stringify(me()))
})

await step('today works for them, and /welcome does not ask again', async () => {
  await go('/today')
  await visible(/สัปดาห์นี้|วันนี้/)
  await audit('/today (new account)')
  await go('/welcome?next=/today')
  expect(new URL(page.url()).pathname === '/today', page.url())
})

await step('an account that once skipped the questions can start from the programme page', async () => {
  state.tables.athlete_profiles = state.tables.athlete_profiles.filter(row => row.user_id !== E2E_NEW)
  state.tables.training_enrollments = []
  Object.assign(me(), { onboarding_persona: null, onboarding_completed_at: '2026-10-01T00:00:00Z' })
  await go('/training/u10-foundation-01')
  await tap(page.getByRole('link', { name: 'เริ่มโปรแกรมนี้' }))
  await page.waitForURL('**/start')
})

await step('a new account from anywhere else is still asked who they are', async () => {
  Object.assign(me(), { onboarding_persona: null, onboarding_completed_at: null })
  await go('/welcome?next=/profile')
  await visible('คุณเป็นใคร?')
})

await step('a new guardian and a new coach land on their day, with their own tabs', async () => {
  for (const [role, title, second] of [['ผู้ปกครอง', 'เริ่มจากเชื่อมกับลูก', 'ลูกของฉัน'], ['โค้ช', 'เริ่มจากสร้างทีมของคุณ', 'ทีม']]) {
    // The second time round the tab still remembers the first role.
    await go('/welcome?again=1')
    await tap(page.getByRole('button', { name: new RegExp(`^${role}`) }))
    await audit(`/welcome (${role})`)
    await tap(page.getByRole('button', { name: 'ไปที่หน้าวันนี้' }))
    await page.waitForURL('**/today')
    await page.getByRole('heading', { level: 1, name: title }).waitFor()
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: second, exact: true }).waitFor()
  }
})

await step('a guardian is not turned into an athlete', async () => {
  const guardian = await h.signedIn(E2E_GUARDIAN)
  await go('/training/u10-foundation-01/start', guardian)
  expect(new URL(guardian.url()).pathname === '/training/u10-foundation-01', guardian.url())
  await visible('ฟีเจอร์นี้สำหรับนักกีฬา', guardian)
  expect(!state.tables.athlete_profiles.some(row => row.user_id === E2E_GUARDIAN), 'profile made')
})

await step('an admin keeps their role, and a failed role read makes nobody an athlete', async () => {
  const admin = await h.signedIn(E2E_ADMIN)
  await go('/training/u10-foundation-01/start', admin)
  expect(new URL(admin.url()).pathname === '/training/u10-foundation-01', admin.url())
  const saved = state.tables.profiles
  state.tables.profiles = saved.filter(row => row.id !== E2E_NEW)
  await go('/training/u10-foundation-01/start')
  expect(new URL(page.url()).pathname === '/training/u10-foundation-01', page.url())
  state.tables.profiles = saved
})

await step('under 11 waits for a guardian, and starts once the link is accepted', async () => {
  state.tables.athlete_profiles = state.tables.athlete_profiles.filter(row => row.user_id !== E2E_NEW)
  state.tables.training_enrollments = []
  Object.assign(me(), { onboarding_persona: null, onboarding_completed_at: null })
  await go('/training/u14-prevention-01/start')
  await page.locator('#tr-birth-date').fill(`${new Date().getFullYear() - 8}-01-01`)
  await visible('ต้องให้ผู้ปกครองยืนยันก่อนเริ่มฝึก')
  await tap(page.getByRole('button', { name: 'ต่อไป: ให้ผู้ปกครองยืนยัน' }))
  await visible('ให้ผู้ปกครองยืนยันก่อน')
  await visible(/e2e-new@example\.com/)
  await audit('/start (waiting for a guardian)')
  await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}signup-guardian.png`, fullPage: true })
  expect(mine('athlete_profiles').length === 1 && mine('training_enrollments').length === 0, 'started without a guardian')
  // Another programme, and opening the page again, wait the same way.
  await go('/training/u10-foundation-01/start')
  await visible('ให้ผู้ปกครองยืนยันก่อน')
  const link = { id: 'gl-new', guardian_id: E2E_GUARDIAN, athlete_id: E2E_NEW, status: 'pending', consent_at: '2026-12-01T00:00:00Z', requested_at: '2026-12-01T00:00:00Z' }
  state.tables.guardian_links.push(link)
  await tap(page.getByRole('link', { name: 'ผู้ปกครองส่งคำขอแล้ว' }))
  await visible('มีคำขอจากผู้ปกครองแล้ว')
  link.status = 'accepted'
  await go('/training/u10-foundation-01/start')
  for (const index of [0, 3]) await tap(page.locator('.tr-days button').nth(index))
  expect(await page.locator('#tr-birth-date').count() === 0, 'asked the birth date twice')
  await tap(page.locator('button.ui-btn-primary'))
  await page.waitForURL('**/session')
  expect(mine('training_enrollments').length === 1, 'not started')
  // The guardian ends the link: said before the next session, not after it.
  link.status = 'revoked'
  await go('/training/u10-foundation-01/session')
  await visible('ให้ผู้ปกครองยืนยันก่อน')
})

await h.finish()
