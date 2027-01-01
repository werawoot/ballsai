// /today (owner, 24 Dec 2026): one ring, one session, one button, all on one phone screen; then the
// short session, saved as a session of the week with its real time. Set-up as athlete-flow.mjs.
import { bangkokToday, E2E_ATHLETE, fakeClockStart } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const page = await h.signedIn(E2E_ATHLETE)
const OUT = process.env.E2E_OUT || '.e2e-out/'
const ms = Date.parse(`${bangkokToday()}T00:00:00Z`)
const weekday = (new Date(ms).getUTCDay() + 6) % 7
const day = n => new Date(ms + n * 864e5).toISOString().slice(0, 10)
const other = weekday >= 2 ? weekday - 2 : weekday + 3
const shot = name => page.screenshot({ path: `${OUT}today-${name}.png` })
const fits = async label => {
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) {
    await page.setViewportSize({ width, height })
    const nav = await page.locator('.bds-nav').boundingBox()
    const button = await page.locator('.td-go').first().boundingBox()
    const at = `${label} at ${width}×${height}`
    expect(button.y + button.height <= nav.y, `${at}: the button is under the bar (${Math.round(button.y + button.height)} > ${Math.round(nav.y)})`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at}: scrolls sideways`)
    await shot(`${label}-${width}`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

await step('with no programme it asks for one', async () => {
  await go('/today')
  await visible('เริ่มจากเลือกโปรแกรมฝึก')
  await audit('/today (no programme)')
  await fits('none')
})

await step('a training day: the ring, today\'s session and the button on one screen', async () => {
  state.tables.training_enrollments.push({ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-ball-mastery-01', weekdays: [other, weekday].sort(), start_date: day(-7 - weekday), status: 'active', created_at: day(-7) })
  if (other < weekday) state.tables.training_checkins.push({ id: 'c1', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: day(-2), drills_done: 8, seconds_trained: 860, effort: 2, created_at: day(-2) })
  await go('/today')
  await visible(`สัปดาห์นี้ ${other < weekday ? 1 : 0} จาก 2 ครั้ง`)
  await visible('ประมาณ 14 นาที')
  await audit('/today (training day)')
  await fits('train')
  // After "very hard" the session opens easier: both pages say the same minutes.
  const past = state.tables.training_checkins
  state.tables.training_checkins = [{ id: 'c0', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: day(-7), drills_done: 8, seconds_trained: 860, effort: 4, created_at: day(-7) }]
  await go('/today')
  await visible('ประมาณ 12 นาที')
  await go('/training/u10-ball-mastery-01/session')
  await visible('จับเวลารวม 12 นาที')
  state.tables.training_checkins = past
  await go('/today')
})

await step('short on time: five drills, one set each, saved with the real time', async () => {
  await tap(page.getByRole('link', { name: /วันนี้มีเวลาน้อย/ }))
  await visible('แบบสั้น 5 นาที')
  expect(await page.locator('.gd-list li').count() === 5, 'not five drills')
  await audit('session (short)')
  await shot('short')
  await tap(page.getByRole('button', { name: 'กลับไปทำเต็มโปรแกรม' }))
  await visible('จับเวลารวม 14 นาที')
  await tap(page.getByRole('button', { name: /วันนี้มีเวลาน้อย/ }))
  await page.clock.install({ time: fakeClockStart() })
  await tap(page.getByRole('button', { name: 'เริ่มแบบสั้น' }))
  await tap(page.getByRole('button', { name: 'เริ่ม', exact: true }))
  await page.clock.runFor(275 * 1000)
  await visible('ฝึกแบบสั้นครบแล้ว!')
  await visible('ท่าที่ฝึก ท่าละ 1 เซต')
  expect(await page.getByText('ท่าที่ทำครบ').count() === 0, 'claims whole drills')
  await tap(page.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('ซ้อมเสร็จแล้ว!')
  const row = state.tables.training_checkins.find(item => item.session_date === bangkokToday())
  expect(row?.seconds_trained === 270, `saved ${JSON.stringify(row)}`)
  expect(row.drills_done === 3, `claims ${row.drills_done} whole drills`)
  const full = other < weekday
  await visible(full ? 'ครบเป้าสัปดาห์นี้แล้ว!' : 'สัปดาห์นี้ 1 จาก 2 ครั้ง')
  await page.waitForTimeout(600)
  await shot('done')
  await audit('session (done)')
})

await step('back on /today it says what was trained', async () => {
  await go('/today')
  await visible('วันนี้ฝึกไป 4:30')
  await audit('/today (done)')
  await fits('done')
})

await step('a rest day has a reason to look in, and no start button', async () => {
  state.tables.training_checkins = []
  state.tables.training_enrollments[0].weekdays = [(weekday + 1) % 7, (weekday + 4) % 7].sort()
  await go('/today')
  await visible('วันนี้วันพัก')
  await visible('ดูท่าของครั้งหน้า')
  expect(await page.getByText('เริ่มฝึก', { exact: true }).count() === 0, 'a start button on a rest day')
  await audit('/today (rest)')
})

await step('the rest day asks one question, keeps the answer on this phone and sends nothing', async () => {
  const choices = page.locator('.td-quiz-choices button')
  await page.waitForTimeout(300)
  expect(await choices.count() === 3, `${await choices.count()} choices`)
  for (const [width, height] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: scrolls sideways`)
    for (const box of await Promise.all((await choices.all()).map(choice => choice.boundingBox()))) expect(box.height >= 44, `a choice is ${box.height} high`)
    if (width === 390) expect((await choices.last().boundingBox()).y + (await choices.last().boundingBox()).height <= (await page.locator('.bds-nav').boundingBox()).y, 'the last choice is under the bar')
    await shot(`rest-${width}`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const writes = state.trace.filter(entry => entry[1] === 'mock' && entry[2] !== 'GET').length
  await tap(choices.first())
  await visible('จำไว้ใช้ครั้งหน้า')
  expect(await page.evaluate(() => document.activeElement?.className) === 'td-quiz-result', 'focus was lost with the button')
  expect(await page.locator('.td-quiz-result .is-right').count() === 1, 'no right answer shown')
  await audit('/today (answered)')
  await shot('rest-answered')
  expect(state.trace.filter(entry => entry[1] === 'mock' && entry[2] !== 'GET').length === writes, 'the answer was sent')
  await go('/today')
  await visible('จำไว้ใช้ครั้งหน้า')
})

await h.finish()
