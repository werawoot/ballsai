// What would make a person stop (owner, 25 Dec 2026): the invitation opened inside LINE, a session cut
// off by a reload, the back button or no signal, and a programme that is over. One athlete does the last
// session of eight weeks through all of it. Set-up as athlete-flow.mjs; docs/e2e.md.
import { bangkokToday, E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const today = Date.parse(`${bangkokToday()}T00:00:00Z`)
const day = n => new Date(today + n * 864e5).toISOString().slice(0, 10)
const weekday = (new Date(today).getUTCDay() + 6) % 7
const PROGRAMME = '/training/u10-foundation-01'
const SESSION = `${PROGRAMME}/session`
const enrol = back => { state.tables.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: [weekday, (weekday + 3) % 7].sort(), start_date: day(-back), status: 'active', created_at: day(-back) }] }
const checkin = back => ({ id: `c${back}`, enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: day(-back), drills_done: 7, seconds_trained: 600, effort: 2, created_at: day(-back) })
const LINE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0'

const line = await h.guest({ userAgent: LINE })
await step('inside LINE, sign-in offers the phone\'s browser and the email code, not Google', async () => {
  await go(`/login?next=${encodeURIComponent(`${PROGRAMME}/start`)}`, line)
  await visible('คุณเปิดหน้านี้ใน LINE', line)
  const way = line.getByRole('link', { name: 'เปิดในเบราว์เซอร์' })
  expect(await way.getAttribute('href') === '/login?next=%2Ftraining%2Fu10-foundation-01%2Fstart&openExternalBrowser=1', `goes to ${await way.getAttribute('href')}`)
  expect(await line.getByRole('button', { name: /Google|Facebook/ }).count() === 0, 'a button that cannot work')
  await visible('ส่งรหัสเข้าอีเมลของฉัน', line)
  await audit('/login (inside LINE)', line)
  await line.screenshot({ path: `${OUT}keep-line-login.png`, fullPage: true })
  // This LINE stays where it is: the page then names the menu instead of the same link again.
  h.expectLoad()
  await way.click()
  await visible('ที่มุมจอ แล้วเลือก', line)
  expect(await line.getByRole('link', { name: 'เปิดในเบราว์เซอร์' }).count() === 0, 'the link that did nothing is still there')
})

await step('inside LINE, the first try offers the way out before training; elsewhere it says nothing', async () => {
  await go('/training/try', line)
  await visible('คุณเปิดหน้านี้ใน LINE', line)
  await audit('/training/try (inside LINE)', line)
  await line.screenshot({ path: `${OUT}keep-line-try.png` })
  // Someone who trained here first, then signs up: the result is in this tab only, and the page says so.
  await line.evaluate(() => sessionStorage.setItem('doensai.first-try', '{}'))
  await go('/login', line)
  await visible('เก็บอยู่ในแอปนี้เท่านั้น', line)
  const guest = await h.guest()
  await go('/training/try', guest)
  await visible('อายุเท่าไร?', guest)
  expect(await guest.locator('.ob').count() === 0, 'an ordinary browser is told to leave')
  await guest.context().close()
  await line.context().close()
})

const page = await h.signedIn(E2E_ATHLETE)
h.main = page
// Counts the screen locks asked for, and lets the test hide and show the page like a phone does.
await page.addInitScript(() => {
  window.locks = 0
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.locks += 1; return { release: async () => {} } } } })
  window.showPage = shown => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: shown ? 'visible' : 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) }
})
// Sixteen sessions, the last one today: every weekday and weekday + 3 since the day after eight weeks ago.
enrol(55)
state.tables.training_checkins = Array.from({ length: 8 }, (_, week) => [checkin(week * 7 + 4), ...(week ? [checkin(week * 7)] : [])]).flat()
let chip = ''

await step('a reload in the middle of a session comes back to the same drill, paused', async () => {
  await go(SESSION)
  await visible('สัปดาห์ 8 · ครั้งที่ 16 จาก 16')
  await tap(page.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await tap(page.getByRole('button', { name: 'เริ่ม', exact: true }))
  await page.waitForTimeout(2300)
  expect(await page.evaluate(() => window.locks) === 1, 'the screen is not kept on')
  await page.evaluate(() => { window.showPage(false); window.showPage(true) })
  expect(await page.evaluate(() => window.locks) === 2, 'the screen is not kept on after coming back from another app')
  await tap(page.getByRole('button', { name: 'ทำเสร็จแล้ว' }))
  chip = await page.locator('.ty-chip').innerText()
  h.expectLoad()
  await page.reload({ waitUntil: 'networkidle' })
  await visible('คุณฝึกค้างไว้')
  await audit('session (stopped partway)')
  await page.screenshot({ path: `${OUT}keep-session.png`, fullPage: true })
  expect(await page.locator('.gl-btn-primary').count() === 1, 'more than one primary button')
  await tap(page.getByRole('button', { name: 'ฝึกต่อ', exact: true }))
  expect(await page.locator('.ty-chip').innerText() === chip, `came back to ${await page.locator('.ty-chip').innerText()}, not ${chip}`)
  const left = await page.locator('.ty-run').innerText()
  await page.waitForTimeout(1300)
  expect(await page.locator('.ty-run').innerText() === left, 'the timer runs by itself')
})

await step('the back button loses nothing either, and no signal at the end keeps the result', async () => {
  await go('/today')
  await tap(page.getByRole('link', { name: 'เริ่มฝึก' }))
  await visible('คุณฝึกค้างไว้')
  await tap(page.getByRole('button', { name: 'ฝึกต่อ', exact: true }))
  // Drill 2 of 7 is on the screen: six skips end the session, with one drill done.
  for (let drill = 2; drill <= 7; drill++) {
    await visible(`ท่า ${drill} / 7`)
    await tap(page.getByRole('button', { name: 'ข้ามท่านี้' }))
  }
  const time = await page.locator('.ty-mega').innerText()
  await page.context().setOffline(true)
  await tap(page.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('บันทึกไม่สำเร็จ')
  await page.context().setOffline(false)
  h.expectLoad()
  await page.reload({ waitUntil: 'networkidle' })
  await visible('ยังไม่ได้บันทึกการฝึก')
  await tap(page.getByRole('button', { name: 'ไปบันทึกผล' }))
  expect(await page.locator('.ty-mega').innerText() === time, `the time became ${await page.locator('.ty-mega').innerText()}, not ${time}`)
  await tap(page.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('ครบโปรแกรมแล้ว!')
  expect(state.tables.training_checkins.filter(row => row.session_date === bangkokToday()).length === 1, 'not one check-in for today')
  expect(await page.evaluate(() => localStorage.getItem('doensai.session')) === null, 'the saved session is still on the phone')
  await audit('session (programme complete)')
  await page.screenshot({ path: `${OUT}keep-complete.png`, fullPage: true })
})

const fits = async name => {
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) {
    await page.setViewportSize({ width, height })
    const nav = await page.locator('.bds-nav').boundingBox()
    const button = await page.locator('.td-go').first().boundingBox()
    expect(button.y + button.height <= nav.y, `${name} at ${width}×${height}: the button is under the bar (${Math.round(button.y + button.height)} > ${Math.round(nav.y)})`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}×${height}: scrolls sideways`)
    await page.screenshot({ path: `${OUT}keep-${name}-${width}.png` })
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

await step('a completed programme is celebrated, and the next one is one tap away', async () => {
  await tap(page.getByRole('link', { name: 'เลือกว่าจะฝึกอะไรต่อ' }))
  await page.waitForURL('**/today')
  await visible('ครบโปรแกรมแล้ว!')
  await visible('ฝึกครบ 16 ครั้ง')
  expect(await page.locator('.td-go').first().innerText() === 'ไปต่อ: วอร์มอัพป้องกันบาดเจ็บ (เยาวชน)', `first: ${await page.locator('.td-go').first().innerText()}`)
  expect(await page.getByText('วันนี้วันพัก').count() === 0, 'still a rest day')
  await audit('/today (programme complete)')
  await fits('completed')
})

await step('another round starts from nothing but keeps every session done', async () => {
  await tap(page.getByRole('link', { name: 'ทำโปรแกรมนี้อีกรอบ' }))
  await page.waitForURL('**/start')
  for (const index of [weekday, (weekday + 3) % 7]) await tap(page.locator('.tr-days button').nth(index))
  h.expectLoad()
  await tap(page.locator('.tr-dock button'))
  // The last session was today, so the new round starts tomorrow and today asks for nothing more.
  await page.waitForURL('**/today')
  await visible('ครั้งต่อไป')
  expect(await page.getByText('เริ่มฝึก', { exact: true }).count() === 0, 'a second session on the same day')
  const [old, fresh] = state.tables.training_enrollments
  expect(old.status === 'finished' && fresh?.status === 'active' && state.tables.training_enrollments.length === 2, JSON.stringify(state.tables.training_enrollments.map(row => row.status)))
  expect(fresh.start_date === day(1), `starts ${fresh.start_date}`)
  await go(SESSION)
  expect(new URL(page.url()).pathname === PROGRAMME, `the session page went to ${page.url()}`)
  await visible('ครั้งแรก:')
  expect(state.tables.training_checkins.length === 16, `${state.tables.training_checkins.length} check-ins`)
  await go('/profile')
  await visible('150 นาที')
  await visible('16 วันซ้อม')
  await go('/progress')
  await visible('16 ครั้ง')
})

await step('someone who comes back after the eight weeks is welcomed to a new round, not told to rest', async () => {
  enrol(70)
  state.tables.training_checkins = [70, 67, 63].map(checkin)
  await go('/today')
  await visible('จบโปรแกรมแล้ว ไปต่อกัน')
  await visible('ฝึกไป 3 จาก 16 ครั้ง')
  await visible('นับจากที่คุณบันทึก')
  expect(await page.locator('.td-go').first().innerText() === 'ทำโปรแกรมนี้อีกรอบ', 'the first button is not another round')
  expect(await page.getByText('วันนี้วันพัก').count() === 0, 'a rest day')
  await audit('/today (programme over)')
  await fits('over')
  await go('/training')
  await visible('จบโปรแกรมแล้ว ไปต่อกัน')
  await visible('จบโปรแกรมแล้ว · ซ้อม 3/16 ครั้ง')
  await audit('/training (programme over)')
  await go(PROGRAMME)
  await visible('เริ่มอีกรอบ')
  await audit(`${PROGRAMME} (programme over)`)
  await go(SESSION)
  expect(new URL(page.url()).pathname === `${PROGRAMME}/start`, `the session page went to ${page.url()}`)
})

await step('a session finished with no signal is still there the next day, and is saved on its own date', async () => {
  enrol(10)
  state.tables.training_checkins = []
  await go(SESSION)
  await tap(page.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await tap(page.getByRole('button', { name: 'เริ่ม', exact: true }))
  await page.waitForTimeout(1300)
  await tap(page.getByRole('button', { name: 'ทำเสร็จแล้ว' }))
  await visible('ท่า 2 / 7')
  // Stopped after one drill: that counts too, and must not be lost.
  await tap(page.getByRole('button', { name: 'จบการฝึกตอนนี้' }))
  await page.context().setOffline(true)
  await tap(page.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('บันทึกไม่สำเร็จ')
  await page.context().setOffline(false)
  // The night passes: what the phone holds is now yesterday's.
  const seconds = await page.evaluate(([from, to]) => {
    const [[slot, row]] = Object.entries(JSON.parse(localStorage.getItem('doensai.session')))
    localStorage.setItem('doensai.session', JSON.stringify({ [slot.replace(from, to)]: { ...row, date: to } }))
    return row.run.elapsed
  }, [bangkokToday(), day(-1)])
  await go('/today')
  await visible('การฝึกนี้ยังไม่ได้บันทึก')
  await audit('/today (a session not saved yet)')
  await page.screenshot({ path: `${OUT}keep-unsaved.png` })
  await tap(page.getByRole('button', { name: 'บันทึกตอนนี้' }))
  await page.getByText('การฝึกนี้ยังไม่ได้บันทึก').waitFor({ state: 'detached', timeout: 10000 })
  const rows = state.tables.training_checkins
  expect(rows.length === 1 && rows[0].session_date === day(-1) && rows[0].seconds_trained === seconds && rows[0].drills_done === 1, `saved ${JSON.stringify(rows)}`)
  expect(await page.evaluate(() => localStorage.getItem('doensai.session')) === null, 'still on the phone after saving')
})

await h.finish()
