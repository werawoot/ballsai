// A first try that becomes the first session (owner, ADR-017 decision 3), then an easier session
// after "very hard". Same set-up as athlete-flow.mjs; see docs/e2e.md. Writes only to the mock.
import { bangkokToday, E2E_ATHLETE, fakeClockStart } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const page = await h.signedIn(E2E_ATHLETE)
const rows = () => state.tables.training_checkins
let trained = 0
let programPath = ''

await step('try a session, and nothing is kept before "sign up"', async () => {
  await go('/training/try')
  await tap(page.getByRole('button', { name: /^10–13 ปี/ }))
  await tap(page.getByRole('button', { name: /คุมบอลดีขึ้น/ }))
  await tap(page.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await page.clock.install({ time: fakeClockStart() })
  await tap(page.getByRole('button', { name: 'เริ่ม', exact: true }))
  await page.clock.runFor(125 * 1000)
  await tap(page.getByRole('button', { name: 'จบการฝึกวันนี้', exact: true }))
  await visible('เลือกนับครั้งนี้')
  const [minutes, seconds] = (await page.locator('.ty-mega').innerText()).split(':').map(Number)
  trained = minutes * 60 + seconds
  expect(trained > 100, `trained ${trained}`)
  expect(await page.evaluate(() => sessionStorage.length + localStorage.length) === 0, 'kept before sign-up')
  await page.clock.resume()
  await tap(page.getByRole('link', { name: 'สมัครแล้วเริ่มโปรแกรมนี้' }))
  // Straight to the schedule (24 Dec 2026), with no programme page in between.
  await page.waitForURL(/\/training\/u10-ball-mastery-01\/start$/)
  programPath = new URL(page.url()).pathname.replace('/start', '')
})

await step('the schedule offers it as today\'s session and saves the real time once', async () => {
  await visible('นับครั้งที่ฉันเพิ่งลอง')
  await audit(`${programPath}/start (first try)`)
  await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out'}/first-try.png`, fullPage: true })
  const weekday = (new Date(`${bangkokToday()}T00:00:00Z`).getUTCDay() + 6) % 7
  for (const index of [weekday, (weekday + 3) % 7]) await tap(page.locator('.tr-days button').nth(index))
  const box = page.getByRole('checkbox')
  expect(!(await box.isChecked()), 'ticked for the person')
  await tap(box)
  // The try's save fails once: the schedule stays, its days lock, and one more press saves the try.
  let refused = 0
  await page.route('**/rest/v1/training_checkins*', route => route.request().method() === 'POST' && refused++ === 0 ? route.fulfill({ status: 500, json: { code: 'XX000', message: 'boom' } }) : route.fallback())
  await tap(page.locator('button.ui-btn-primary'))
  await visible('ยังบันทึกครั้งที่ลองไม่ได้')
  expect(await page.locator('.tr-days button').first().isDisabled(), 'days still editable')
  await tap(page.locator('button.ui-btn-primary'))
  await page.waitForURL('**/session')
  expect(state.tables.training_enrollments.length === 1, 'enrolled twice')
  await visible('วันนี้')
  expect(rows().length === 1, `check-ins: ${rows().length}`)
  expect(rows()[0].seconds_trained === trained && rows()[0].session_date === bangkokToday(), JSON.stringify(rows()[0]))
  expect(rows()[0].drills_done === 0 && rows()[0].effort == null, JSON.stringify(rows()[0]))
  expect((await page.locator('.week-ring text').textContent()).startsWith('1/'), 'the plan did not count it')
  expect(await page.evaluate(() => sessionStorage.getItem('doensai.first-try')) === null, 'still offered')
})

await step('after "very hard" the next session is easier, and the full one is one tap away', async () => {
  rows()[0].session_date = new Date(Date.parse(`${bangkokToday()}T00:00:00Z`) - 864e5).toISOString().slice(0, 10)
  rows()[0].effort = 4
  state.tables.training_enrollments[0].start_date = rows()[0].session_date
  await go(`${programPath}/session`)
  await visible('ครั้งก่อนคุณตอบว่าเหนื่อยมาก')
  await audit(`${programPath}/session (easier)`)
  await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out'}/easier.png` })
  const eased = await page.getByText(/วันนี้ \d+ เซต/).count()
  expect(eased > 0, 'no drill says its sets today')
  await tap(page.getByRole('button', { name: 'ทำเต็มตามโปรแกรม' }))
  await visible('ครบทุกเซตตามโปรแกรม')
  expect(await page.getByText(/วันนี้ \d+ เซต/).count() === 0, 'still easier')
  await tap(page.getByRole('button', { name: 'กลับไปแบบเบากว่า' }))
  await tap(page.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await visible(/เซต 1\/3/)
})

await step('switching language keeps what the person was doing', async () => {
  await go('/training/try')
  await tap(page.getByRole('button', { name: /^10–13 ปี/ }))
  await tap(page.locator('.bds-lang-switch'))
  await visible('Question 2 of 2')
  await tap(page.locator('.bds-lang-switch'))
  await visible('ข้อ 2 / 2')
})

await step('a page names the text of its own language only, and survives a failed first try', async () => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } })
  const tab = await context.newPage()
  // The message files are the only big scripts with this key; a page must name just its own.
  const textScripts = async locale => {
    const html = await (await fetch(`${h.BASE}/training/try`, { headers: { cookie: `NEXT_LOCALE=${locale}` } })).text()
    const urls = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map(match => match[1]))]
    const files = await Promise.all(urls.map(async url => ({ url, text: await (await fetch(`${h.BASE}${url}`)).text() })))
    return files.filter(file => file.text.length > 80_000 && file.text.includes('switchShort')).map(file => file.url)
  }
  const thai = await textScripts('th'), english = await textScripts('en')
  expect(thai.length === 1 && english.length === 1 && thai[0] !== english[0], JSON.stringify({ thai, english }))
  let asked = 0
  await tab.route(`**${thai[0]}`, route => asked++ === 0 ? route.abort() : route.continue())
  await tab.goto(`${h.BASE}/training/try`)
  await tap(tab.getByRole('button', { name: /^10–13 ปี/ }))
  await tab.getByText('ข้อ 2 / 2').waitFor()
  expect(asked === 2, `asked ${asked} time(s)`)
  await context.close()
})

await h.finish()
