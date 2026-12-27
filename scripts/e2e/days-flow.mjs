// Other training days for a running programme (T76, owner 27 Dec 2026; ADR-017 decision 22): from the programme's page,
// with what is trained kept, no signal, a programme stopped elsewhere, and a database without sql/130.
import { bangkokToday, E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const today = bangkokToday()
const day = n => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const weekday = date => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
const NAMES = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']
const PROGRAMME = '/training/u10-foundation-01'
// Two sessions in the week before last week's end, on days that are not today's or tomorrow's.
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
  await visible('เปลี่ยนวันไม่สำเร็จ')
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

await step('stopped in another tab, the change is refused', async () => {
  await go(`${PROGRAMME}/days`)
  for (const n of next) await tap(button(NAMES[n]))
  for (const n of old) await tap(button(NAMES[n]))
  state.tables.training_enrollments[0].status = 'stopped'
  await tap(button('บันทึกวันซ้อมใหม่'))
  await visible('เปลี่ยนวันไม่สำเร็จ')
  expect(state.tables.training_enrollments[0].weekdays.join() === next.join(), 'changed a stopped programme')
})

await h.finish()
