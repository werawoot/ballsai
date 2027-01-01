// What a tester meets in the first two weeks (owner, 26 Dec 2026): leaving a programme without losing anything,
// keeping the app on the home screen, the source of a drill in the reader's language, and the headers that keep
// other sites from framing ours. Set-up as athlete-flow.mjs; docs/e2e.md.
import { bangkokToday, E2E_ATHLETE, E2E_COACH, E2E_GUARDIAN, E2E_ORGANIZER } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const today = bangkokToday()
const day = n => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const weekday = date => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
const PROGRAMME = '/training/u10-foundation-01'
const START = '/welcome' // where the icon opens (app/manifest.ts)
const enrolment = (id, program_id, more = {}) => ({ id, athlete_id: E2E_ATHLETE, program_id, weekdays: [day(-2), day(-1), today].map(weekday).sort(), start_date: day(-2), status: 'active', created_at: day(-2), ...more })
const CORS = { 'access-control-allow-origin': '*' }
const checkin = date => ({ id: `c${date}`, enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: date, drills_done: 7, seconds_trained: 600, effort: 2, created_at: date })
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

const page = await h.signedIn(E2E_ATHLETE)
// Both answers can be pressed: neither is under the button fixed to the bottom of the page.
const answersShow = async () => {
  const dock = await page.locator('.tr-dock').boundingBox()
  for (const name of ['หยุดโปรแกรม', 'ซ้อมต่อ']) {
    const answer = await page.getByRole('button', { name, exact: true }).boundingBox()
    expect(answer.y >= 0 && answer.y + answer.height <= dock.y, `"${name}" is at ${Math.round(answer.y)}–${Math.round(answer.y + answer.height)}, the bottom button at ${Math.round(dock.y)}`)
  }
}
state.tables.training_enrollments = [enrolment('e1', 'u10-foundation-01')]
state.tables.training_checkins = [checkin(day(-2)), checkin(today)]

await step('a programme says where the athlete stands, and asks before it stops', async () => {
  await go(PROGRAMME)
  await visible('กำลังซ้อมโปรแกรมนี้')
  const card = page.locator('.tr-mine')
  for (const part of ['ซ้อมแล้ว 2/24 ครั้ง', 'นับจากที่คุณบันทึก']) expect((await card.innerText()).includes(part), await card.innerText())
  await audit(`${PROGRAMME} (running)`)
  await card.screenshot({ path: `${OUT}leave-card.png` })
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรมนี้' }))
  await visible('หยุดโปรแกรมนี้ใช่ไหม?')
  expect(await page.evaluate(() => document.activeElement?.id) === 'tr-stop-ask', 'focus did not follow the question')
  await answersShow()
  await audit(`${PROGRAMME} (asked)`)
  await page.screenshot({ path: `${OUT}leave-asked.png` })
  await tap(page.getByRole('button', { name: 'ซ้อมต่อ', exact: true }))
  expect(await page.evaluate(() => document.activeElement?.textContent) === 'หยุดโปรแกรมนี้', 'focus did not go back to the button')
  expect(state.tables.training_enrollments[0].status === 'active', 'stopped without a yes')
})

await step('with no signal or a slow database nothing is stopped, and a session not saved yet goes in before the stop', async () => {
  // Yesterday's session ended in a field with no signal: this phone still holds it.
  await page.evaluate(([userId, date]) => localStorage.setItem('doensai.session', JSON.stringify({ [`e1 ${date}`]: { userId, enrollmentId: 'e1', date, plan: '', ended: true, short: false, easier: false, drills: 3, run: { step: 0, left: 0, elapsed: 300, done: [], finished: true } } })), [E2E_ATHLETE, day(-1)])
  await go(PROGRAMME)
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรมนี้' }))
  await visible('ยังไม่ได้บันทึก จะบันทึกให้ก่อนหยุด')
  await page.context().setOffline(true)
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรม', exact: true }))
  await visible('หยุดไม่สำเร็จ')
  const untouched = () => state.tables.training_enrollments[0].status === 'active' && state.tables.training_checkins.length === 2
  expect(untouched(), 'something changed with no signal')
  await page.context().setOffline(false)
  let timeouts = 0
  await page.route('**/rest/v1/training_checkins*', route => route.request().method() === 'POST' && timeouts++ === 0
    ? route.fulfill({ status: 500, headers: CORS, json: { code: '57014', message: 'canceling statement due to statement timeout' } })
    : route.continue())
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรม', exact: true }))
  await visible('หยุดไม่สำเร็จ')
  expect(timeouts === 1 && untouched(), 'a slow database lost the session or stopped the programme')
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรม', exact: true }))
  await visible('หยุดโปรแกรมแล้ว ครั้งที่บันทึกไว้ยังอยู่')
  const [stopped] = state.tables.training_enrollments
  const saved = state.tables.training_checkins.find(row => row.session_date === day(-1))
  expect(stopped.status === 'stopped' && saved?.seconds_trained === 300 && saved.drills_done === 3, JSON.stringify([stopped.status, saved]))
  expect(await page.evaluate(() => localStorage.getItem('doensai.session')) === null, 'the session is still on the phone')
  expect(await page.evaluate(() => document.activeElement?.textContent.startsWith('หยุดโปรแกรมแล้ว')), 'focus did not follow the result')
  await visible('เริ่มโปรแกรมนี้')
  await audit(`${PROGRAMME} (stopped)`)
  await page.screenshot({ path: `${OUT}leave-stopped.png` })
})

await step('everything trained is still counted, the days in a row too', async () => {
  await go('/today')
  await visible('เริ่มจากเลือกโปรแกรมฝึก')
  await go('/progress')
  const totals = await page.locator('.pg-stats').innerText()
  for (const part of ['3 ครั้ง', '25 นาที', '3 วัน']) expect(totals.includes(part), `no "${part}" in ${totals.replace(/\s+/g, ' ')}`)
})

await step('another programme chosen on a day already trained starts the next day', async () => {
  await go('/training/u10-ball-mastery-01/start')
  for (const date of [today, day(1), day(3)].map(weekday)) if (await page.locator('.tr-days button[aria-pressed="true"]').count() < 2) await tap(page.locator('.tr-days button').nth(date))
  h.expectLoad()
  await tap(page.locator('.tr-dock button'))
  await page.waitForURL('**/today')
  await visible('วันนี้วันพัก')
  const fresh = state.tables.training_enrollments.find(row => row.program_id === 'u10-ball-mastery-01')
  expect(fresh?.start_date === day(1), `starts ${fresh?.start_date}`)
  // Nor can a second session of the day be opened by its address: the programme says when the first one is.
  await go('/training/u10-ball-mastery-01/session')
  expect(new URL(page.url()).pathname === '/training/u10-ball-mastery-01', `the session page went to ${page.url()}`)
  await visible('ครั้งแรก:')
  expect(await page.getByText('ไปซ้อมวันนี้').count() === 0, 'a second session the same day')
  await audit('/training/[programId] (starts tomorrow)')
  await page.screenshot({ path: `${OUT}leave-tomorrow.png` })
  await go('/progress')
  await visible('ฝึก 3 วันในช่วงนี้ · ต่อเนื่อง 3 วันฝึก')
})

await step('two days into the new programme, the thirty days still show what was trained in the old one', async () => {
  // As if the change was two days ago: the old one trained three days in a row until then, the new one since.
  state.tables.training_enrollments = [
    enrolment('e2', 'u10-ball-mastery-01', { weekdays: [day(-1), today].map(weekday).sort(), start_date: day(-1) }),
    enrolment('e1', 'u10-foundation-01', { weekdays: [day(-4), day(-3), day(-2)].map(weekday).sort(), start_date: day(-4), status: 'stopped', updated_at: `${day(-2)}T12:00:00Z` }),
  ]
  state.tables.training_checkins = [checkin(day(-4)), checkin(day(-3)), checkin(day(-2)), { ...checkin(day(-1)), enrollment_id: 'e2' }]
  await go('/progress')
  await visible('ฝึก 4 วันในช่วงนี้ · ต่อเนื่อง 4 วันฝึก')
})

await step('what only this phone holds never goes without a word, and "stopped" is said only when it is', async () => {
  state.tables.training_enrollments = [enrolment('e1', 'u10-foundation-01')]
  state.tables.training_checkins = [checkin(day(-2))]
  const row = (date, ended) => ({ userId: E2E_ATHLETE, enrollmentId: 'e1', date, plan: '', ended, short: false, easier: false, drills: 3, run: { step: 0, left: 5, elapsed: 300, done: [], finished: ended } })
  await page.evaluate(kept => localStorage.setItem('doensai.session', JSON.stringify(kept)), { [`e1 ${day(-1)}`]: row(day(-1), true), [`e1 ${today}`]: row(today, false) })
  // A child under 11 whose guardian ended the link: the database takes no session (sql/127).
  await page.route('**/rest/v1/training_checkins*', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 400, headers: CORS, json: { code: 'P0001', message: 'TRAINING_GUARDIAN_REQUIRED' } })
    : route.continue())
  await go(PROGRAMME)
  await tap(page.getByRole('button', { name: 'หยุดโปรแกรมนี้' }))
  await visible('วันนี้มีครั้งที่ซ้อมค้างไว้')
  await visible('จะบันทึกให้ก่อนหยุด')
  const stop = page.getByRole('button', { name: 'หยุดโปรแกรม', exact: true })
  const status = () => state.tables.training_enrollments[0].status
  await tap(stop)
  await visible('บันทึกครั้งที่ซ้อมไว้ไม่ได้')
  expect(status() === 'active', 'stopped before the person heard what would be lost')
  expect(await page.getByText('จะบันทึกให้ก่อนหยุด').count() === 0, 'still promises to save it')
  for (const height of [844, 640]) {
    await page.setViewportSize({ width: height === 640 ? 360 : 390, height })
    await go(PROGRAMME)
    await tap(page.getByRole('button', { name: 'หยุดโปรแกรมนี้' }))
    await answersShow()
    await tap(stop)
    await visible('บันทึกครั้งที่ซ้อมไว้ไม่ได้')
    await answersShow()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await audit(`${PROGRAMME} (a session that cannot be saved)`)
  await page.screenshot({ path: `${OUT}leave-refused.png` })
  // Somebody else signed in in another tab: the update finds no row of theirs, which is no error.
  await page.route('**/rest/v1/training_enrollments*', route => route.request().method() === 'PATCH' ? route.fulfill({ status: 204, headers: CORS }) : route.continue())
  await tap(stop)
  await visible('หยุดไม่สำเร็จ')
  expect(status() === 'active', status())
  await page.unroute('**/rest/v1/training_enrollments*')
  await tap(stop)
  await visible('หยุดโปรแกรมแล้ว ครั้งที่บันทึกไว้ยังอยู่')
  expect(status() === 'stopped' && state.tables.training_checkins.length === 1, `${status()}, ${state.tables.training_checkins.length} check-ins`)
  await page.unroute('**/rest/v1/training_checkins*')
  await page.evaluate(() => localStorage.removeItem('doensai.session'))
})

await step('a fourth programme says which page to stop one on', async () => {
  state.tables.training_enrollments = ['u10-foundation-01', 'u10-ball-mastery-01', 'u14-prevention-01'].map((id, index) => enrolment(`e${index + 1}`, id))
  await go('/training/u14-game-skills-01/start')
  for (const index of [0, 2, 4]) await tap(page.locator('.tr-days button').nth(index))
  if (await page.locator('.tr-dock button').isDisabled()) await tap(page.locator('.tr-days button').nth(5))
  await tap(page.locator('.tr-dock button'))
  await visible('ไม่เกิน 3 โปรแกรม')
  await audit('/training/[programId]/start (three running)')
  await tap(page.getByRole('link', { name: 'ดูโปรแกรมที่กำลังซ้อม' }))
  await page.waitForURL('**/training?tab=mine')
  await visible('โปรแกรมของฉัน')
})

const trainedToday = () => {
  state.tables.training_enrollments = [enrolment('e1', 'u10-foundation-01')]
  state.tables.training_checkins = [checkin(day(-2)), checkin(today)]
}

await step('Android: after training, one tap installs through the browser\'s own prompt', async () => {
  trainedToday()
  // Training mode, as every new account: the bar's first tab is /today.
  state.tables.profiles.find(row => row.id === E2E_ATHLETE).app_mode = 'training'
  const android = await h.signedIn(E2E_ATHLETE, { userAgent: ANDROID })
  await go(PROGRAMME, android)
  // The browser offers it once, on whatever page is open; the app keeps it until /today asks.
  const stopped = await android.evaluate(() => {
    window.asked = 0
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { window.asked += 1; window.dispatchEvent(new Event('appinstalled')) } })
    window.dispatchEvent(offer)
    return offer.defaultPrevented
  })
  expect(stopped, 'the browser\'s own pop-up is not held back')
  await tap(android.locator('.bds-nav a').first())
  await android.waitForURL('**/today')
  await visible('เก็บ DOENSAI ไว้บนหน้าจอ', android)
  await audit('/today (install, Android)', android)
  await android.screenshot({ path: `${OUT}install-android.png`, fullPage: true })
  await tap(android.getByRole('button', { name: 'ติดตั้ง', exact: true }))
  await android.locator('.ia').waitFor({ state: 'detached', timeout: 10000 })
  expect(await android.evaluate(() => window.asked) === 1, 'the prompt was not asked once')
  await go('/today', android)
  await visible('วันนี้ฝึกไป', android)
  expect(await android.locator('.ia').count() === 0, 'offered again after installing')
  await android.context().close()
})

await step('iPhone: the steps are named, and closing them is remembered', async () => {
  const iphone = await h.signedIn(E2E_ATHLETE, { userAgent: IPHONE })
  await go('/today', iphone)
  await tap(iphone.getByRole('button', { name: 'ดูวิธีติดตั้ง' }))
  await visible('เพิ่มไปยังหน้าจอโฮม', iphone)
  const last = await iphone.locator('.ia li').last().boundingBox()
  expect(last.y + last.height <= (await iphone.locator('.bds-nav').boundingBox()).y, 'the steps open under the bottom bar')
  await audit('/today (install, iPhone)', iphone)
  await iphone.screenshot({ path: `${OUT}install-iphone.png`, fullPage: true })
  for (const width of [320, 390]) {
    await iphone.setViewportSize({ width, height: 844 })
    expect(await iphone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `scrolls sideways at ${width}`)
  }
  await tap(iphone.getByRole('button', { name: 'ไม่ต้องแสดงอีก' }))
  await go('/today', iphone)
  await visible('วันนี้ฝึกไป', iphone)
  expect(await iphone.locator('.ia').count() === 0, 'back after being closed')
  await iphone.context().close()
})

await step('a day still to train, someone who has not trained yet and a computer are not asked to install', async () => {
  state.tables.training_checkins = [checkin(day(-2))]
  const android = await h.signedIn(E2E_ATHLETE, { userAgent: ANDROID })
  await go('/today', android)
  await visible('เริ่มฝึก', android)
  expect(await android.locator('.ia').count() === 0, 'beside the start button')
  // A programme just chosen, nothing trained yet, on a rest day.
  state.tables.training_enrollments = [enrolment('e1', 'u10-foundation-01', { weekdays: [weekday(day(1))], start_date: today })]
  state.tables.training_checkins = []
  await go('/today', android)
  await visible('วันนี้วันพัก', android)
  expect(await android.locator('.ia').count() === 0, 'before a first session')
  await android.context().close()
  trainedToday()
  await go('/today')
  await visible('วันนี้ฝึกไป')
  expect(await page.locator('.ia').count() === 0, 'offered on a computer')
})

await step('opened from an iPhone\'s home screen, sign-in is by the email code, which always comes back', async () => {
  const icon = await h.guest({ userAgent: IPHONE.replace(/ Version.*/, ' Mobile/15E148') })
  await icon.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await go(START, icon)
  expect(new URL(icon.url()).pathname === '/login', `opened ${icon.url()}`)
  await visible('ใช้อีเมลเดิมที่สมัครไว้', icon)
  expect(await icon.getByRole('button', { name: /Google|Facebook/ }).count() === 0, 'a way in that may not come back')
  await audit('/login (from the home screen)', icon)
  await icon.screenshot({ path: `${OUT}install-login.png`, fullPage: true })
  await icon.context().close()
})

await step('the icon opens each role\'s own first page, and nobody is sent away from training they asked for', async () => {
  await go(START)
  expect(new URL(page.url()).pathname === '/today', `an athlete landed on ${page.url()}`)
  for (const [who, lands, shows] of [[E2E_COACH, '/today', 'เริ่มจากสร้างทีมของคุณ'], [E2E_GUARDIAN, '/today', null], [E2E_ORGANIZER, '/profile', null]]) {
    const person = await h.signedIn(who)
    // The icon, and /login for someone signed in.
    for (const from of [START, '/login']) {
      await go(from, person)
      expect(new URL(person.url()).pathname === lands, `${who} went from ${from} to ${person.url()}`)
    }
    if (shows) await visible(shows, person)
    // "ของฉัน" is still a page of its own (an icon kept from before), also when it was what asked for the sign-in.
    for (const from of ['/profile', '/welcome?next=/profile']) {
      await go(from, person)
      expect(new URL(person.url()).pathname === '/profile', `${who} went from ${from} to ${person.url()}`)
    }
    await person.context().close()
  }
})

// "ผู้จัด" is saved as a coach until an admin approves it (ADR-013); without this they opened on a coach's empty day.
await step('the icon opens on the request of somebody waiting to be an organizer, and on the day again once answered', async () => {
  const person = await h.signedIn(E2E_COACH)
  const request = { id: 'or-1', user_id: E2E_COACH, status: 'pending', created_at: '2027-01-01T00:00:00Z', decided_at: null, decision_reason: null, org_name: 'ชมรมฟุตบอลทดสอบ', province: 'เชียงใหม่' }
  state.tables.organizer_requests = [request]
  await go(START, person)
  expect(new URL(person.url()).pathname === '/organizer-request', `opened ${person.url()}`)
  await visible('ชมรมฟุตบอลทดสอบ', person)
  await person.screenshot({ path: `${OUT}organizer-waiting.png`, fullPage: true })
  await audit('/organizer-request (waiting)', person)
  request.status = 'declined'
  await go(START, person)
  expect(new URL(person.url()).pathname === '/today', `once answered: ${person.url()}`)
  state.tables.organizer_requests = []
  await person.context().close()
})

await step('deleting my data is one line at the end of the page, which its link opens every time', async () => {
  const person = await h.signedIn(E2E_COACH)
  await go('/profile', person)
  const card = person.locator('#delete-data')
  const ask = card.getByRole('button', { name: 'ขอลบข้อมูลของฉัน' })
  const closed = (await card.boundingBox()).height
  expect(closed <= 90 && !await ask.isVisible(), `closed it is ${closed} high`)
  await audit('/profile (coach)', person)
  for (let time = 0; time < 2; time++) {
    await tap(person.locator('a[href="#delete-data"]'))
    await ask.waitFor()
    await person.waitForTimeout(400)
    const { y } = await card.boundingBox()
    expect(y >= 0 && y < 844, `the card is out of sight: ${y}`)
    await person.screenshot({ path: `${OUT}delete-open.png` })
    if (!time) await audit('/profile (delete card open)', person)
    await tap(card.locator('summary'))
    await ask.waitFor({ state: 'hidden' })
  }
  await person.screenshot({ path: `${OUT}delete-closed.png`, fullPage: true })
  // An address that names it opens it as well.
  await go('/today', person)
  await go('/profile#delete-data', person)
  await ask.waitFor()
  await person.context().close()
})

await step('the browser accepts the app\'s file as installable', async () => {
  await go('/')
  const cdp = await page.context().newCDPSession(page)
  const { url, errors, data } = await cdp.send('Page.getAppManifest')
  expect(url === `${BASE}/manifest.webmanifest` && errors.length === 0 && JSON.parse(data).start_url === START, JSON.stringify({ url, errors }))
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  // Playwright's browsers are private windows, where nothing can be installed; that is the only objection.
  const objections = installabilityErrors.map(error => error.errorId).filter(id => id !== 'in-incognito')
  expect(objections.length === 0, objections.join(', '))
})

await step('a drill names its source in Thai for a Thai reader', async () => {
  await go('/training/drills/c1-jog')
  const text = await h.mainText()
  expect(text.includes('การทดลองแบบสุ่ม') && text.includes('CC BY') && !/Randomised|Warm-up structure/.test(text), text.slice(-700))
  await audit('/training/drills/c1-jog')
  await page.screenshot({ path: `${OUT}drill-source.png`, fullPage: true })
})

await step('every kind of answer refuses to be framed or guessed at', async () => {
  for (const path of ['/', '/login', '/today', '/api/highlights/0/media', '/brand/app-192.png', '/manifest.webmanifest', '/not-a-real-page']) {
    const headers = (await page.request.get(BASE + path, { maxRedirects: 0 })).headers()
    expect(headers['content-security-policy'] === "frame-ancestors 'none'" && headers['x-frame-options'] === 'DENY' && headers['x-content-type-options'] === 'nosniff' && headers['referrer-policy'] === 'strict-origin-when-cross-origin', `${path}: ${JSON.stringify(headers)}`)
  }
  const outside = await h.guest()
  await outside.route('http://other.example/', route => route.fulfill({ contentType: 'text/html', body: `<iframe src="${BASE}/login" width="300" height="600"></iframe>` }))
  h.expectLoad()
  await outside.goto('http://other.example/')
  await outside.waitForTimeout(800)
  const framed = outside.frames().find(frame => frame !== outside.mainFrame())
  expect(!(await framed.content().catch(() => '')).includes('อีเมล'), 'another site can show our sign-in page inside its own')
  await outside.context().close()
})

await h.finish()
