// End-to-end check of the athlete's main path in a real browser (owner, 13 Nov 2026: "ทำเลยครับ"
// to a browser click test plus an accessibility audit). What the rendering tests cannot show: that
// the buttons work. Against a production build of the app that talks to
// scripts/e2e/mock-supabase.mjs, it signs in as one athlete and walks:
//   choose a goal → open a programme → set the schedule → the guided session on a fake clock, save (no pain question since 11 Dec 2026, and at 14 no
//   question of how hard it was, no runs, no self-tests and no height: sql/144) → at 20 that question too →
//   "done" (and the same session finished in a second tab) → /progress → a self-test result,
//   corrected the same day → the history and a delete → the home reminder, first time and due
//   again → the guardian's view of the child, and a not-found for a child who is not theirs.
// On every page it also runs axe-core (WCAG 2.1 A/AA rules) and fails on serious or critical
// findings. It writes nothing outside the mock's memory. See docs/e2e.md.
import { bangkokToday, E2E_ATHLETE, E2E_GUARDIAN, fakeClockStart } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, mainText, tap, audit, BASE } = h
const page = await h.signedIn(E2E_ATHLETE)
const onceCount = /(?<![\d,])1 ครั้ง/ // "1 ครั้ง", not "11 ครั้ง"


const todayWeekday = (new Date(Date.parse(`${bangkokToday()}T00:00:00Z`)).getUTCDay() + 6) % 7
const daysAgo = days => new Date(Date.parse(`${bangkokToday()}T00:00:00Z`) - days * 864e5).toISOString().slice(0, 10)
let programPath = ''
let secondTab = null
const athlete = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
const born = { child: athlete.birth_date, adult: '1995-03-04' }

await step('choose a goal on /training', async () => {
  await go('/training?tab=programs')
  await audit('/training (goal step)')
  await tap(page.getByRole('button', { name: /คุมบอลดีขึ้น/ }))
  await visible('เป้าหมาย: คุมบอลดีขึ้น')
  const goals = state.tables.athlete_training_goals.filter(row => row.athlete_id === E2E_ATHLETE && row.ended_at == null)
  expect(goals.length === 1 && goals[0].goal_key === 'ball_control', `current goals: ${JSON.stringify(goals)}`)
  await audit('/training (programmes)')
})

await step('open a programme and start it', async () => {
  const first = page.locator('a.tg-program:not(.is-locked)').first()
  programPath = await first.getAttribute('href')
  await first.click()
  await page.waitForURL(`**${programPath}`)
  await audit(programPath)
  await page.getByRole('link', { name: 'เริ่มโปรแกรมนี้' }).click()
  await page.waitForURL('**/start')
})

await step('set the schedule with today in it', async () => {
  await audit(`${programPath}/start`)
  const days = page.locator('.tr-days button')
  const confirm = page.locator('button.ui-btn-primary')
  for (const offset of [0, 2, 4, 1, 3, 5, 6]) {
    if (await confirm.isEnabled()) break
    const button = days.nth((todayWeekday + offset) % 7)
    if ((await button.getAttribute('aria-pressed')) !== 'true') await tap(button)
  }
  expect(await confirm.isEnabled(), 'the schedule could not be confirmed')
  await tap(confirm)
  await page.waitForURL('**/session')
  expect(state.tables.training_enrollments.filter(row => row.status === 'active').length === 1, 'enrollment not saved')
})

// The guided session runs on a fake clock (Playwright's page.clock), so its timer runs in moments:
// start, play, then a minute at a time until the finish screen shows. Only as far as needed: a
// clock run far ahead makes the test session's token look old and the app asks to refresh it.
async function runToFinish(tab) {
  for (let minute = 0; minute < 45; minute++) {
    if (await tab.getByText('ท่าที่ทำครบ').count()) return
    await tab.clock.runFor(60 * 1000)
  }
  throw new Error('the guided session did not finish within 45 fake minutes')
}

async function trainThrough(tab, effort) {
  await tap(tab.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await tap(tab.getByRole('button', { name: 'เริ่ม', exact: true }))
  await runToFinish(tab)
  await visible('ท่าที่ทำครบ', tab)
  if (effort) await tap(tab.getByRole('button', { name: effort, exact: true }))
  await tap(tab.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('ซ้อมเสร็จแล้ว!', tab)
}

await step('a legacy check-in warns that time and effort were not confirmed', async () => {
  const tab = h.watch(await page.context().newPage())
  h.focus(tab)
  await tab.clock.install({ time: fakeClockStart() })
  h.expectLoad()
  await tab.goto(BASE + `${programPath}/session`, { waitUntil: 'networkidle' })
  let writes = 0
  await tab.route('**/rest/v1/training_checkins*', route => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    return writes === 1
      ? route.fulfill({ status: 400, json: { code: 'PGRST204', message: 'column missing' } })
      : route.fulfill({ status: 201, body: '' })
  })
  await tap(tab.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await tap(tab.getByRole('button', { name: 'เริ่ม', exact: true }))
  await tab.clock.fastForward(45 * 60 * 1000)
  await visible('ท่าที่ทำครบ', tab)
  await tap(tab.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('เช็กอินแล้ว แต่ยืนยันเวลา', tab)
  expect(writes === 2 && await tab.locator('.tr-result').count() === 0, 'unverified time shown as saved')
  await tab.close()
  h.focus(page)
})

await step('train the guided session to the end and save, with no question of how hard it was at 14', async () => {
  // Two tabs on a fake clock, opened on the same session before either finishes it; the main tab
  // keeps the real clock for the steps after these two.
  const sessionTab = h.watch(await page.context().newPage())
  secondTab = h.watch(await page.context().newPage())
  for (const tab of [sessionTab, secondTab]) {
    await tab.clock.install({ time: fakeClockStart() })
    h.expectLoad()
    await tab.goto(BASE + `${programPath}/session`, { waitUntil: 'networkidle' })
  }
  h.focus(sessionTab)
  await audit(`${programPath}/session (plan)`, sessionTab)
  await visible(/เด็กควรมีผู้ใหญ่อยู่ด้วยตอนฝึก/, sessionTab)
  await tap(sessionTab.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await audit(`${programPath}/session (timer)`, sessionTab)
  await tap(sessionTab.getByRole('button', { name: 'เริ่ม', exact: true }))
  await runToFinish(sessionTab)
  await visible('ท่าที่ทำครบ', sessionTab)
  const [minutes, seconds] = (await sessionTab.locator('.ty-mega').innerText()).split(':').map(Number)
  await audit(`${programPath}/session (finish)`, sessionTab)
  expect(await sessionTab.getByRole('button', { name: 'เหนื่อย', exact: true }).count() === 0, 'a 14-year-old is asked how hard it was')
  await tap(sessionTab.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('ซ้อมเสร็จแล้ว!', sessionTab)
  const doneTime = sessionTab.locator('.tr-result b')
  await doneTime.waitFor({ state: 'visible' })
  const [doneMinutes, doneSeconds] = (await doneTime.innerText()).split(':').map(Number)
  expect(doneMinutes === minutes && doneSeconds === seconds, 'done screen time differs from the finish screen')
  const rows = state.tables.training_checkins
  expect(rows.length === 1, 'check-in not saved')
  expect(rows[0].effort == null, `effort saved: ${rows[0].effort}`)
  expect(rows[0].seconds_trained === minutes * 60 + seconds, 'saved seconds differ from the finish screen')
  expect(rows[0].seconds_trained > 0 && rows[0].drills_done > 0, `minutes or drills not saved: ${JSON.stringify(rows[0])}`)
  await audit(`${programPath}/session (done)`, sessionTab)
  await sessionTab.close()
  h.focus(page)
})

await step('finishing the same session in the other tab keeps one check-in', async () => {
  h.focus(secondTab)
  await trainThrough(secondTab, null)
  expect(state.writes.includes('conflict:training_checkins'), 'the second tab never reached the unique key')
  expect(state.tables.training_checkins.length === 1, 'a second check-in was written')
  await secondTab.close()
})

await step('a later visit the same day shows it as done', async () => {
  await go(`${programPath}/session`)
  await visible('วันนี้ซ้อมแล้ว')
  expect(state.tables.training_checkins.length === 1, 'a second check-in was written')
})

await step('/progress shows the session and the goal', async () => {
  await go('/progress')
  const text = await mainText()
  expect(onceCount.test(text), `no "1 ครั้ง" in: ${text.slice(0, 300)}`)
  await visible('เป้าหมาย: คุมบอลดีขึ้น')
  await audit('/progress')
})

await step('at 14 the self-tests, the runs and the height are closed, each with one way on', async () => {
  expect(await page.locator('a[href="/progress/tests"]').count() === 0, '/progress links to the self-tests')
  for (const path of ['/progress/tests', '/training?tab=run']) {
    await go(path)
    await visible('เปิดให้อายุ 20 ปีขึ้นไปก่อน')
    expect(await page.locator('#st-juggling-value, .tg-run form').count() === 0, `${path}: a form is there`)
    expect(await page.getByRole('link', { name: 'ไปฝึกวันนี้' }).count() === 1, `${path}: no way on`)
    await audit(`${path} (at 14)`)
    await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}closed-${path.includes('run') ? 'run' : 'tests'}.png`, fullPage: true })
  }
  expect(await page.locator('a[href="/training?tab=run"]').count() === 0, 'the running tab is there')
  // The server refuses it as well, for a request that does not come from the page.
  const answer = await page.evaluate(async date => { const response = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add', requestId: crypto.randomUUID(), date, km: '5', minutes: '30', seconds: '0' }) }); return [response.status, (await response.json()).code] }, bangkokToday())
  expect(answer.join() === '403,adultsFirst' && state.tables.run_logs.length === 0, `answered ${answer}`)
  await go('/profile')
  expect(await page.locator('.pf-test-due').count() === 0, 'the home asks for a self-test')
  await go('/profile/edit')
  expect(await page.locator('#pf-height').count() === 0, 'a height is asked for')
})

await step('at 20 the same session asks how hard it was, and keeps the answer', async () => {
  athlete.birth_date = born.adult
  state.tables.training_checkins = []
  const tab = h.watch(await page.context().newPage())
  await tab.clock.install({ time: fakeClockStart() })
  h.expectLoad()
  await tab.goto(BASE + `${programPath}/session`, { waitUntil: 'networkidle' })
  h.focus(tab)
  await trainThrough(tab, 'เหนื่อย')
  const rows = state.tables.training_checkins
  expect(rows.length === 1 && rows[0].effort === 3, JSON.stringify(rows))
  await tab.close()
  h.focus(page)
})

await step('enter a self-test result, then correct it the same day', async () => {
  await go('/progress/tests')
  await audit('/progress/tests (cards)')
  const juggling = () => state.tables.athlete_self_tests.filter(row => row.test_key === 'juggling')
  await page.fill('#st-juggling-value', '12')
  await tap(page.locator('#st-juggling-value').locator('xpath=ancestor::form').getByRole('button', { name: 'บันทึกผล' }))
  await visible('ครั้งล่าสุด 12 ครั้ง')
  expect(juggling().length === 1 && juggling()[0].value === 12, `after the first save: ${JSON.stringify(juggling())}`)
  await page.fill('#st-juggling-value', '15')
  await tap(page.getByRole('button', { name: 'แก้ผลของวันนี้' }).first())
  await visible('ครั้งล่าสุด 15 ครั้ง')
  expect(juggling().length === 1 && juggling()[0].value === 15, `after the correction: ${JSON.stringify(juggling())}`)
})

await step('the history lists the result and deletes it', async () => {
  await go('/progress/tests/history?test=juggling')
  await visible('15 ครั้ง')
  await audit('/progress/tests/history')
  await tap(page.getByRole('button', { name: /^ลบผลวันที่/ }).first())
  for (let waited = 0; state.tables.athlete_self_tests.length > 0 && waited < 5000; waited += 100) await page.waitForTimeout(100)
  expect(state.tables.athlete_self_tests.length === 0, `the delete never reached the database (writes: ${state.writes.slice(-3).join(', ')})`)
  await page.waitForFunction(() => !document.querySelector('.st-history li'), null, { timeout: 10000 }).catch(() => { throw new Error('deleted, but the list still shows the row') })
})

await step('the home asks for a first self-test: all three', async () => {
  await go('/profile')
  await audit('/profile (athlete home)')
  const card = page.locator('.pf-test-due')
  await card.waitFor({ timeout: 10000 })
  const text = (await card.innerText()).replace(/\s+/g, ' ')
  expect(text.includes('ลองวัดพัฒนาการครั้งแรก') && text.includes('แบบทดสอบตัวเอง 3 อย่าง'), `reminder says: ${text}`)
})

await step('the home asks again only for the test four weeks old', async () => {
  state.tables.athlete_self_tests.push(
    { id: 'old-juggling', athlete_id: E2E_ATHLETE, test_key: 'juggling', value: 20, test_date: daysAgo(30) },
    { id: 'new-plank', athlete_id: E2E_ATHLETE, test_key: 'plank', value: 40, test_date: daysAgo(3) },
    { id: 'new-jump', athlete_id: E2E_ATHLETE, test_key: 'long_jump', value: 150, test_date: daysAgo(3) },
  )
  await go('/profile')
  const text = (await page.locator('.pf-test-due').innerText()).replace(/\s+/g, ' ')
  expect(text.includes('ถึงเวลาทดสอบแล้ว') && text.includes('แบบทดสอบตัวเอง 1 อย่าง'), `reminder says: ${text}`)
})

await step('a height is saved at 20; a birth date changed to under 20 asks first, and takes the health records with it', async () => {
  state.tables.run_logs.push({ id: 'old-run', user_id: E2E_ATHLETE, request_id: 'old-run', run_date: daysAgo(3), distance_m: 3000, duration_s: 1200, created_at: daysAgo(3) })
  await go('/profile/edit')
  await page.locator('#pf-height').fill('171')
  await tap(page.getByRole('button', { name: 'บันทึก', exact: true }))
  await visible('บันทึกข้อมูลแล้ว')
  expect(athlete.height_cm === 171, `the height is ${athlete.height_cm}`)
  await go('/profile/edit')
  expect(await page.locator('#pf-height').inputValue() === '171', 'the saved height is not shown back')
  // The harness says yes to every question of the browser; here the answer is the point.
  page.removeAllListeners('dialog')
  const save = async answer => {
    await page.locator('#pf-birth-date').fill(born.child)
    const asked = new Promise(resolve => page.once('dialog', async dialog => { const words = dialog.message(); await (answer ? dialog.accept() : dialog.dismiss()); resolve(words) }))
    await tap(page.getByRole('button', { name: 'บันทึก', exact: true }))
    expect((await asked).includes('จะถูกลบ'), 'the question does not say what goes')
  }
  await save(false)
  expect(athlete.birth_date === born.adult && athlete.height_cm === 171, 'saved after "cancel"')
  await save(true)
  await visible('บันทึกข้อมูลแล้ว')
  page.on('dialog', dialog => dialog.accept())
  const left = [athlete.birth_date, athlete.height_cm ?? null, state.tables.run_logs.length, state.tables.athlete_self_tests.length, state.tables.training_checkins[0].effort]
  expect(JSON.stringify(left) === JSON.stringify([born.child, null, 0, 0, null]), `left: ${JSON.stringify(left)}`)
})

const guardian = await h.signedIn(E2E_GUARDIAN)

await step('the guardian sees the child\'s progress, read only', async () => {
  await go(`/guardian/${E2E_ATHLETE}/progress`, guardian)
  await visible('พัฒนาการของ ทดสอบ อัตโนมัติ', guardian)
  const text = await mainText(guardian)
  expect(onceCount.test(text), `no "1 ครั้ง" in: ${text.slice(0, 300)}`)
  expect(text.includes('คุมบอลดีขึ้น'), 'the goal is missing')
  // Nothing on the page writes: no form, no input, no button but the header's language switch.
  expect(await guardian.locator('main form, main input, main button:not(.bds-lang-switch)').count() === 0, 'the guardian page has a control')
  await audit('/guardian/[athleteId]/progress', guardian)
})

await step('another child\'s id is a not-found page for the guardian', async () => {
  h.expectLoad()
  const response = await guardian.goto(`${BASE}/guardian/33333333-3333-4333-8333-333333333333/progress`, { waitUntil: 'networkidle' })
  const text = await guardian.locator('body').innerText()
  expect(!text.includes('ทดสอบ อัตโนมัติ'), 'the page named a child')
  // A real 404 since the root route skeleton went (15 Nov 2026); under it, notFound() streamed a 200.
  expect(response.status() === 404, `status ${response.status()}, not 404`)
})

await step('on a slow connection the goal change waits for the page, with no early full load', async () => {
  // The page data for /training takes 4 seconds, longer than GoalPicker's grace: the picker must
  // wait for the navigation still on its way instead of reloading over it (review, 14 Nov 2026).
  // A full load is allowed only at the ceiling (6 s), when a navigation still pending is stuck.
  const slow = async route => { if (route.request().headers().rsc && !route.request().headers()['next-router-prefetch']) await new Promise(resolve => setTimeout(resolve, 4000)); await route.continue() }
  await go('/training?tab=programs&goal=change')
  await page.route('**/training?*', slow)
  const loads = []
  let clickedAt = 0
  const countLoad = request => { if (request.resourceType() === 'document' && !request.redirectedFrom()) loads.push(Date.now() - clickedAt) }
  page.on('request', countLoad)
  try {
    clickedAt = Date.now()
    await tap(page.getByRole('button', { name: /แข็งแรงขึ้น/ }))
    await page.getByText('เป้าหมาย: ฟิตขึ้นและแข็งแรงขึ้น').first().waitFor({ timeout: 20000 }).catch(async () => {
      const busy = await page.locator('.tg-goal-pick').getAttribute('aria-busy').catch(() => 'no picker')
      throw new Error(`no new goal after 20 s; url ${new URL(page.url()).search}, picker aria-busy ${busy}, full loads at ${loads.join(', ') || 'none'} ms`)
    })
  } finally {
    page.off('request', countLoad)
    await page.unroute('**/training?*', slow)
  }
  const early = loads.filter(at => at < 5500)
  expect(early.length === 0, `the picker loaded the page again in full at ${early.join(', ')} ms, while the navigation was on its way`)
})

// Running mode V1 (ADR-016, sql/108): the athlete logs a run alone, a retried save is one run,
// the week is measured against a goal, and a run can be removed.
await step('log a run on the running tab; a retried save is one run', async () => {
  athlete.birth_date = born.adult
  await go('/training?tab=run')
  await visible('บันทึกการวิ่ง')
  await page.getByLabel('ระยะทาง (กม.)').fill('5')
  await page.getByLabel('นาที', { exact: true }).fill('30')
  await tap(page.getByRole('button', { name: 'บันทึก', exact: true }))
  await visible('บันทึกแล้ว')
  const runs = () => state.tables.run_logs.filter(row => row.user_id === E2E_ATHLETE)
  expect(runs().length === 1 && runs()[0].distance_m === 5000 && runs()[0].duration_s === 1800, `runs: ${JSON.stringify(runs())}`)
  await visible('6:00 /กม.')
  // The same request twice (a retry after a lost answer): one run. The day is this computer's: the page's own clock is the
  // fake one of the session.
  const answers = await page.evaluate(async date => {
    const body = JSON.stringify({ action: 'add', requestId: '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d', date, km: '3', minutes: '20', seconds: '0' })
    const send = () => fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then(response => response.json())
    return [await send(), await send()]
  }, bangkokToday())
  expect(answers[0].id && answers[0].id === answers[1].id && runs().length === 2, `answers ${JSON.stringify(answers)}, runs ${runs().length}`)
  await audit('/training?tab=run', page)
})

await step('a weekly goal measures this week, and a run can be removed', async () => {
  await go('/training?tab=run')
  await page.getByLabel('จำนวนต่อสัปดาห์').fill('2')
  await tap(page.getByRole('button', { name: 'ตั้งเป้า', exact: true }))
  await visible('ถึงเป้าแล้ว')
  expect(state.tables.run_goals.some(row => row.user_id === E2E_ATHLETE && row.unit === 'runs' && row.target === 2), `goals: ${JSON.stringify(state.tables.run_goals)}`)
  await tap(page.getByRole('button', { name: /^ลบการวิ่งวันที่/ }).first())
  for (let waited = 0; state.tables.run_logs.length !== 1 && waited < 10000; waited += 100) await page.waitForTimeout(100)
  expect(state.tables.run_logs.length === 1, `runs left: ${state.tables.run_logs.length}`)
})

await h.finish()
