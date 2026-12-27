// The training reminder (owner, 27 Dec 2026; ADR-017 decision 21): turned on after a first session, changed, paused,
// turned off, a guardian for a child under 11, and a phone that signs out. The service worker is the real one and gets a
// real push from the browser's own tools; only the browser's push service, which needs the internet, is a stand-in.
import { bangkokToday, E2E_ATHLETE, E2E_GUARDIAN } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const today = bangkokToday()
const day = n => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const weekday = date => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
const athlete = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
const born = athlete.birth_date
state.pushKey = 'BGD-1LolWp0xyWHrdMY1bWjASbiSO2H6bOZpYi5g8p-2eQP-EAi4vJmkGunpVii8ZPLxsgwtfp9Rd6PClNRGIpk'
state.tables.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: [day(-1), today].map(weekday).sort(), start_date: day(-1), status: 'active', created_at: day(-1) }]
const session = date => ({ id: `c${date}`, enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: date, drills_done: 7, seconds_trained: 600, effort: 2, created_at: date })
state.tables.training_checkins = [session(today)]
const rows = () => state.tables.training_reminders ?? [], phones = () => state.tables.push_devices ?? []

// The browser asks and subscribes for real; this answers for the person and for Google.
const standIn = answer => {
  let permission = sessionStorage.getItem('permission') ?? 'default'
  Object.defineProperty(Notification, 'permission', { get: () => permission })
  Notification.requestPermission = async () => { permission = answer; sessionStorage.setItem('permission', answer); return answer }
  const kept = () => { const endpoint = sessionStorage.getItem('endpoint'); return endpoint && { endpoint, options: { applicationServerKey: null }, unsubscribe: async () => { sessionStorage.removeItem('endpoint'); return true } } }
  PushManager.prototype.getSubscription = async () => kept()
  PushManager.prototype.subscribe = async ({ userVisibleOnly, applicationServerKey }) => {
    if (!userVisibleOnly || applicationServerKey.length !== 65) throw new Error('bad request')
    sessionStorage.setItem('endpoint', 'https://fcm.googleapis.com/fcm/send/e2e')
    return kept()
  }
}
const phone = async (answer = 'granted', who = E2E_ATHLETE) => {
  const tab = await h.signedIn(who)
  await tab.addInitScript(standIn, answer)
  h.focus(tab)
  return tab
}
const page = await phone()

await step('nothing is offered before the first session, or before the sender is ready', async () => {
  state.tables.training_checkins = []
  await go('/today', page)
  await visible('เริ่มฝึก', page)
  expect(await page.locator('.rm, .rm-line').count() === 0, 'a reminder beside the start button')
  state.tables.training_checkins = [session(today)]
  const key = state.pushKey; state.pushKey = null
  await go('/today', page)
  await visible('วันนี้ฝึก', page)
  expect(await page.locator('.rm, .rm-line').count() === 0, 'offered with nothing to send it')
  state.pushKey = key
})

await step('after a session it is offered, and closed it stays one quiet button', async () => {
  await go('/today', page)
  await visible('ให้เราเตือนวันซ้อมไหม?', page)
  await audit('/today (reminder offered)', page)
  await page.locator('.rm').screenshot({ path: `${OUT}reminder-offer.png` })
  await page.screenshot({ path: `${OUT}reminder-today.png`, fullPage: true })
  await tap(page.getByRole('button', { name: 'ไม่เป็นไร' }))
  await go('/today', page)
  await visible('เตือนวันซ้อม', page)
  expect(await page.locator('.rm').count() === 0, 'the offer came back')
  await tap(page.getByRole('button', { name: 'เตือนวันซ้อม' }))
  await visible('ให้เราเตือนวันซ้อมไหม?', page)
})

await step('one tap turns it on at the time chosen, for this phone', async () => {
  await page.locator('.rm select').selectOption('18:30')
  await tap(page.getByRole('button', { name: 'เปิดเตือน' }))
  await visible('เปิดเตือนแล้ว', page)
  await visible('เตือนวันซ้อม 18:30 น.', page)
  expect(rows().length === 1 && rows()[0].send_at === '18:30' && phones().length === 1, JSON.stringify([rows(), phones()]))
  await audit('/today (reminder on)', page)
})

await step('a push with nothing in it shows the words, and nobody is named', async () => {
  // The small headless browser of the other steps shows no notifications; the full one does. Its own record of what it
  // displayed is read, not the desktop's list: a computer with no desktop, as on GitHub, has none.
  const worker = await page.evaluate(async () => (await navigator.serviceWorker.ready).active.scriptURL)
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const full = await chromium.launch({ channel: 'chromium', args: ['--disable-features=SystemNotifications,NativeNotifications'] })
  try {
    const context = await full.newContext(), tab = await context.newPage()
    await context.grantPermissions(['notifications'], { origin: BASE })
    await tab.goto(`${BASE}/login`)
    await tab.evaluate(async url => { await navigator.serviceWorker.register(url); await navigator.serviceWorker.ready }, worker)
    const cdp = await context.newCDPSession(tab), found = new Promise(done => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && done(registrations[0].registrationId)))
    const seen = []
    cdp.on('ServiceWorker.workerErrorReported', ({ errorMessage }) => seen.push(`worker: ${errorMessage.errorMessage}`))
    cdp.on('BackgroundService.backgroundServiceEventReceived', ({ backgroundServiceEvent: { eventName, eventMetadata } }) => seen.push([eventName, ...eventMetadata.map(({ key, value }) => `${key}: ${value}`).sort()].join(' | ')))
    await cdp.send('BackgroundService.startObserving', { service: 'notifications' })
    await cdp.send('BackgroundService.setRecording', { shouldRecord: true, service: 'notifications' })
    await cdp.send('ServiceWorker.enable')
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE, registrationId: await found, data: '' })
    for (let i = 0; i < 100 && !seen.length; i++) await tab.waitForTimeout(100)
    expect(seen[0] === 'Notification displayed | Body: แตะเพื่อดูแผนของวันนี้ | Title: วันนี้มีซ้อมนะ', `${await tab.evaluate(() => Notification.permission)}; ${seen.join(' // ') || 'nothing happened'}`)
  } finally { await full.close() }
})

await step('the time can be changed on any day, and a phone lost to the database is given back once', async () => {
  state.tables.training_checkins = [session(day(-1))]
  state.tables.push_devices = []
  await page.evaluate(() => localStorage.removeItem('doensai.push'))
  await go('/today', page)
  await visible('เริ่มฝึก', page)
  await page.waitForFunction(() => localStorage.getItem('doensai.push'))
  expect(phones().length === 1, 'the phone was not given back')
  await tap(page.getByRole('button', { name: 'เปลี่ยน', exact: true }))
  await page.locator('.rm select').selectOption('07:00')
  await page.locator('.rm').screenshot({ path: `${OUT}reminder-change.png` })
  await tap(page.getByRole('button', { name: 'บันทึกเวลา' }))
  await visible('เปลี่ยนเวลาแล้ว', page)
  expect(rows()[0].send_at === '07:00', rows()[0].send_at)
})

await step('a tap on it opens today, and paused on a training day it stays one quiet line', async () => {
  await go('/reminded', page)
  await page.waitForURL(`${BASE}/today`)
  rows()[0].paused_at = today
  await go('/today', page)
  await visible('หยุดเตือนวันซ้อมไว้ก่อน', page)
  expect(await page.locator('.rm').count() === 0, 'a question beside the start button')
  await audit('/today (reminder paused, training day)', page)
  state.tables.training_checkins = [session(today)]
})

await step('paused, it asks; "keep reminding" goes on, and "stop" leaves nothing', async () => {
  rows()[0].paused_at = today
  await go('/today', page)
  await visible('ยังอยากให้เตือนอยู่ไหม?', page)
  await audit('/today (reminder paused)', page)
  await page.locator('.rm').screenshot({ path: `${OUT}reminder-paused.png` })
  await tap(page.getByRole('button', { name: 'เตือนต่อ' }))
  await visible('เตือนวันซ้อม 07:00 น.', page)
  expect(await page.evaluate(() => document.activeElement?.textContent) === 'เปิดเตือนแล้ว', 'focus did not follow the result')
  expect(rows()[0].paused_at === null, 'still paused')
  await page.context().setOffline(true)
  await tap(page.getByRole('button', { name: 'เปลี่ยน', exact: true }))
  await tap(page.getByRole('button', { name: 'เลิกเตือน' }))
  await visible('ทำไม่สำเร็จ', page)
  await page.context().setOffline(false)
  await tap(page.getByRole('button', { name: 'เลิกเตือน' }))
  await page.waitForFunction(() => !document.querySelector('.rm.is-on'))
  expect(rows().length === 0, 'a row is left')
})

await step('a phone that says no is told where to change it', async () => {
  state.tables.training_checkins = [session(today)]
  const other = await phone('denied')
  await go('/today', other)
  await tap(other.getByRole('button', { name: 'เปิดเตือน' }))
  await visible('เครื่องนี้ยังไม่อนุญาตให้แจ้งเตือน', other)
  expect(rows().length === 0 && phones().length <= 1, 'saved all the same')
  await go('/today', other)
  expect(await other.locator('.rm').count() === 0, 'offered to a phone that said no')
  await other.context().close()
})

await step('under 11 the child is told who can, and the guardian turns it on', async () => {
  athlete.birth_date = `${Number(today.slice(0, 4)) - 9}-01-01`
  h.focus(page)
  await go('/today', page)
  await visible('ให้ผู้ปกครองเปิดได้ที่หน้าผู้ปกครอง', page)
  const parent = await phone('granted', E2E_GUARDIAN)
  await go(`/guardian/${E2E_ATHLETE}/progress`, parent)
  await visible('เตือนคุณเมื่อถึงวันซ้อมของลูกไหม?', parent)
  await audit('/guardian/[athleteId]/progress (reminder offered)', parent)
  await parent.screenshot({ path: `${OUT}reminder-guardian.png`, fullPage: true })
  await tap(parent.getByRole('button', { name: 'เปิดเตือน' }))
  await visible('เตือนวันซ้อม 17:00 น.', parent)
  expect(rows().length === 1 && rows()[0].user_id === E2E_GUARDIAN && rows()[0].athlete_id === E2E_ATHLETE, JSON.stringify(rows()))
  await go('/reminded', parent)
  await parent.waitForURL(`${BASE}/guardian/${E2E_ATHLETE}/progress`)
  await go('/today', page)
  await page.waitForTimeout(300)
  expect(!(await page.locator('main').innerText()).includes('ให้ผู้ปกครองเปิดได้'), 'the child is still told to ask')
  await parent.context().close()
  state.tables.training_reminders = []
  // A parent on an iPhone, and one inside LINE, are told what it takes.
  for (const [userAgent, words] of [['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'บน iPhone ต้องเก็บ DOENSAI ไว้บนหน้าจอโฮมก่อน'], ['Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/137.0 Mobile Safari/537.36 Line/15.0.0', 'ให้เปิดหน้านี้ใน Chrome หรือ Safari']]) {
    const none = await h.signedIn(E2E_GUARDIAN, { userAgent })
    await none.addInitScript(() => { delete window.PushManager })
    await go(`/guardian/${E2E_ATHLETE}/progress`, none)
    await visible(words, none)
    await none.context().close()
  }
  state.tables.training_reminders = []
  athlete.birth_date = born
})

await step('signing out stops the reminders on this phone', async () => {
  await go('/today', page)
  await page.evaluate(() => sessionStorage.setItem('endpoint', 'https://fcm.googleapis.com/fcm/send/e2e'))
  await go('/me', page)
  h.expectLoad()
  await tap(page.getByRole('button', { name: 'ออกจากระบบ' }))
  await page.waitForURL(`${BASE}/`)
  expect(await page.evaluate(() => sessionStorage.getItem('endpoint')) === null, 'the phone would still be reminded')
})

await h.finish()
