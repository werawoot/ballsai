// Other training days for a running programme (T76, owner 27 Dec 2026; ADR-017 decision 22): from the programme's page,
// with what is trained kept, no signal, a programme stopped elsewhere, and a database without sql/130.
import { bangkokToday, E2E_ATHLETE, E2E_COACH } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const today = bangkokToday()
const day = n => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const weekday = date => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
const NAMES = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']
const PROGRAMME = '/training/u10-foundation-01'
// Trained on three days so far; the weekdays are not today's or tomorrow's, which the change picks.
const old = [weekday(day(-5)), weekday(day(-4))].sort((a, b) => a - b)
const row = { id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: old, start_date: day(-12), status: 'active', created_at: day(-12) }
const done = [day(-12), day(-11), day(-5)]
state.tables.training_enrollments = [row]
state.tables.training_checkins = done.map(date => ({ id: `c${date}`, enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: date, drills_done: 7, seconds_trained: 600, effort: 2, created_at: date }))
const page = await h.signedIn(E2E_ATHLETE)
const pressed = () => page.locator('.tr-days button[aria-pressed="true"]').evaluateAll(all => all.map(one => one.getAttribute('aria-label')))
const button = name => page.getByRole('button', { name, exact: true })
const next = [weekday(today), weekday(day(1))].sort((a, b) => a - b)

await step('before sql/130 nothing is offered, and the address says it is not ready', async () => {
  await go(PROGRAMME)
  await visible('กำลังซ้อมโปรแกรมนี้')
  expect(await page.getByRole('link', { name: 'เปลี่ยนวันซ้อม' }).count() === 0, 'offered with nowhere to keep the old days')
  await go(`${PROGRAMME}/days`)
  expect(await page.locator('.tr-days').count() === 0, 'the form shows')
  Object.assign(row, { days_from: null, kept_dates: [] })
})

await step('the days are shown as they are, and the page says what a change does before it is saved', async () => {
  await go(PROGRAMME)
  await audit(PROGRAMME)
  await tap(page.getByRole('link', { name: 'เปลี่ยนวันซ้อม' }))
  await page.waitForURL(`${BASE}${PROGRAMME}/days`)
  expect((await pressed()).join() === old.map(n => NAMES[n]).join(), (await pressed()).join())
  expect(await button('ยังเป็นวันเดิม').isDisabled(), 'can save the same days')
  await visible('3 จาก 16 ครั้ง ไม่หายไปไหน')
  for (const n of old) await tap(button(NAMES[n]))
  await visible('เลือกอีก 2 วัน')
  for (const n of next) await tap(button(NAMES[n]))
  expect(await button('บันทึกวันซ้อมใหม่').isEnabled(), 'cannot save')
  await audit(`${PROGRAMME}/days`)
  await page.screenshot({ path: `${OUT}days-form.png` })
})

await step('with no signal it says so and nothing changes; then one press changes it and keeps every session', async () => {
  await page.context().setOffline(true)
  await tap(button('บันทึกวันซ้อมใหม่'))
  await visible('ยังบันทึกไม่ได้')
  expect(row.weekdays.join() === old.join() && row.days_from === null, JSON.stringify(row))
  await page.context().setOffline(false)
  await tap(button('บันทึกวันซ้อมใหม่'))
  await visible('เปลี่ยนวันซ้อมแล้ว')
  const now = state.tables.training_enrollments[0]
  expect(now.weekdays.join() === next.join() && now.days_from === today && now.start_date === day(-12), JSON.stringify(now))
  expect(now.kept_dates.includes(day(-12)) && now.kept_dates.every(date => date < today), JSON.stringify(now.kept_dates))
  expect(state.tables.training_checkins.length === 3, 'a session was touched')
  expect(await page.evaluate(() => document.activeElement?.textContent.startsWith('เปลี่ยนวันซ้อมแล้ว')), 'focus did not follow the result')
  await audit(`${PROGRAMME}/days (changed)`)
})

await step('today is a training day now, and the programme still counts three', async () => {
  await tap(page.getByRole('link', { name: 'กลับไปหน้าวันนี้' }).or(page.locator('.tr-mine a')).first())
  await page.waitForURL(`${BASE}/today`)
  await visible('เริ่มฝึก')
  await go(PROGRAMME)
  expect((await page.locator('.tr-mine').innerText()).includes('ซ้อมแล้ว 3/16 ครั้ง'), await page.locator('.tr-mine').innerText())
  await visible(next.map(n => NAMES[n]).join(' · '))
})

await step('from /today the days are one tap away, and a tab left open never undoes a newer change', async () => {
  await go('/today')
  await tap(page.getByRole('link', { name: 'เปลี่ยนวันซ้อม' }))
  await page.waitForURL(`${BASE}${PROGRAMME}/days`)
  const now = state.tables.training_enrollments[0], elsewhere = [weekday(today), weekday(day(2))].sort((a, b) => a - b)
  for (const n of next) await tap(button(NAMES[n]))
  for (const n of old) await tap(button(NAMES[n]))
  now.weekdays = elsewhere
  await tap(button('บันทึกวันซ้อมใหม่'))
  await visible('ข้อมูลเพิ่งเปลี่ยนไป')
  expect(state.tables.training_enrollments[0].weekdays.join() === elsewhere.join(), 'the newer change is gone')
})

await step('a session finished with no signal goes in first, and is kept', async () => {
  const date = day(-1)
  await page.evaluate(([userId, at]) => localStorage.setItem('doensai.session', JSON.stringify({ [`e1 ${at}`]: { userId, enrollmentId: 'e1', date: at, plan: '', ended: true, short: false, easier: false, drills: 3, run: { step: 0, left: 0, elapsed: 300, done: [], finished: true } } })), [E2E_ATHLETE, date])
  await tap(button('บันทึกวันซ้อมใหม่'))
  await visible('เปลี่ยนวันซ้อมแล้ว')
  expect(state.tables.training_checkins.some(row => row.session_date === date && row.seconds_trained === 300), 'the session was not sent')
  expect(await page.evaluate(() => localStorage.getItem('doensai.session')) === null, 'still on the phone')
})

await step('stopped in another tab, the change is refused', async () => {
  await go(`${PROGRAMME}/days`)
  for (const n of old) await tap(button(NAMES[n]))
  for (const n of next) await tap(button(NAMES[n]))
  state.tables.training_enrollments[0].status = 'stopped'
  await tap(button('บันทึกวันซ้อมใหม่'))
  await page.waitForURL(`${BASE}${PROGRAMME}`)
  expect(state.tables.training_enrollments[0].weekdays.join() === old.join(), 'changed a stopped programme')
})

await step('the last invitation answered, what was done with it stays on the page', async () => {
  const coach = await h.signedIn(E2E_COACH)
  state.staffTeams = [{ staff_id: '99999999-9999-4999-8999-999999999991', team_id: '99999999-9999-4999-8999-999999999992', team_name: 'ทีมชวน', head_name: 'โค้ชใหญ่', tournament_name: null, status: 'pending' }]
  await go('/team-members', coach)
  await visible('ทีมชวน', coach)
  await tap(coach.locator('#tm-todo').getByRole('button').last())
  await coach.waitForFunction(() => !document.body.innerText.includes('ทีมชวน'))
  expect(state.staffTeams.length === 0, 'not answered')
  await coach.waitForTimeout(500)
  expect(await coach.locator('#tm-todo [role=status]').isVisible(), 'the answer went with the invitation')
  await go('/team-members', coach)
  expect(await coach.locator('#tm-todo').isHidden(), 'an empty section shows')
  await coach.context().close()
})

await h.finish()
