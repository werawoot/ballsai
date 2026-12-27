// The drill that moves (owner, 26 Dec 2026): it runs with the session's timer and stands still with it, and the still
// picture is there for a phone that cannot play it or asks for less motion. The files are the app's own.
// Set-up as athlete-flow.mjs; docs/e2e.md.
import { bangkokToday, E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const ms = Date.parse(`${bangkokToday()}T00:00:00Z`)
const day = n => new Date(ms + n * 864e5).toISOString().slice(0, 10)
const weekday = (new Date(ms).getUTCDay() + 6) % 7
const SESSION = '/training/u10-ball-mastery-01/session', DRILL = '/training/drills/b1-sole-rolls'
state.tables.training_enrollments.push({ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-ball-mastery-01', weekdays: [weekday, (weekday + 3) % 7].sort(), start_date: day(-weekday), status: 'active', created_at: day(-7) })

const LOOPS = '**/training/drills/*.mp4'
const moves = tab => tab.waitForFunction(() => { const loop = document.querySelector('video'); return loop && !loop.paused && loop.currentTime > 0 && getComputedStyle(loop).opacity === '1' }, null, { timeout: 8000 })
const stands = tab => tab.waitForFunction(() => document.querySelector('video')?.paused, null, { timeout: 4000 })
const start = async tab => { await go(SESSION, tab); await tap(tab.getByRole('button', { name: /^เริ่มฝึก/ })) }

const page = await h.signedIn(E2E_ATHLETE)

await step('the drill shows its movement before the timer starts, and is the one picture on the screen', async () => {
  await start(page)
  await moves(page)
  expect(await page.getByText('ภาพประกอบ', { exact: true }).count() === 0, 'the illustration of another movement is still there')
  await audit('session (moving drill)')
  for (const [width, height] of [[390, 844], [375, 667], [320, 568], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    const [picture, play, wide] = [await page.locator('.ty-demo-img').boundingBox(), await page.locator('.ty-play').boundingBox(), await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)]
    expect(!wide, `${width}×${height}: scrolls sideways`)
    expect(picture.height >= 90 && picture.width >= 110, `${width}×${height}: the drill is ${Math.round(picture.width)}×${Math.round(picture.height)}`)
    if (height > 500) expect(play.y + play.height <= height, `${width}×${height}: the start button ends at ${Math.round(play.y + play.height)}`)
    await page.screenshot({ path: `${OUT}moving-${width}.png` })
  }
  await page.setViewportSize({ width: 390, height: 844 })
})

await step('it runs with the timer and stands still on a pause and on a rest', async () => {
  // The loop's own button first: whoever is still reading can stop it without starting the timer.
  await tap(page.getByRole('button', { name: 'หยุดภาพ' }))
  await stands(page)
  await tap(page.getByRole('button', { name: 'ดูท่าขยับ' }))
  await moves(page)
  await tap(page.locator('.ty-play'))
  // Paused within the first second, before the clock has counted one.
  await tap(page.getByRole('button', { name: 'หยุดชั่วคราว' }))
  await stands(page)
  await tap(page.locator('.ty-play'))
  await moves(page)
  await tap(page.getByRole('button', { name: 'ทำเสร็จแล้ว' }))
  await visible('พักก่อน')
  await stands(page)
})

await step('the next drill brings its own movement', async () => {
  await tap(page.getByRole('button', { name: 'ข้ามท่านี้' }))
  await page.waitForFunction(() => document.querySelector('video')?.src.endsWith('/b2-cone-gates.mp4'))
  await moves(page)
})

await step('on the drill page the reader stops and starts it', async () => {
  await go(DRILL)
  await moves(page)
  await audit(DRILL)
  for (const locale of ['th', 'en']) {
    await page.context().addCookies([{ name: 'locale', value: locale, domain: 'localhost', path: '/' }])
    await page.setViewportSize({ width: 320, height: 568 })
    await go(DRILL)
    const [label, button] = [await page.locator('.tr-drill-img small').boundingBox(), await page.locator('.tr-drill-img button').boundingBox()]
    expect(button.y + button.height <= label.y, `${locale}: the button and the label meet`)
  }
  await page.context().addCookies([{ name: 'locale', value: 'th', domain: 'localhost', path: '/' }])
  await page.setViewportSize({ width: 390, height: 844 })
  await go(DRILL)
  await moves(page)
  await tap(page.getByRole('button', { name: 'หยุดภาพ' }))
  await stands(page)
  await tap(page.getByRole('button', { name: 'ดูท่าขยับ' }))
  await moves(page)
  await visible('หยุดภาพ')
  await page.screenshot({ path: `${OUT}moving-drill.png` })
})

await step('a device that asks for less motion is not sent the loop until its owner asks', async () => {
  const calm = await h.signedIn(E2E_ATHLETE, { reducedMotion: 'reduce' }), asked = []
  calm.on('request', request => { if (request.url().endsWith('.mp4')) asked.push(request.url()) })
  await start(calm)
  await calm.waitForTimeout(600)
  expect(asked.length === 0 && await calm.evaluate(() => document.querySelector('video').paused), 'it moved')
  expect(await calm.locator('.ty-demo-img img').evaluate(still => still.complete && still.naturalWidth > 0), 'no still picture')
  await go(DRILL, calm)
  await tap(calm.getByRole('button', { name: 'ดูท่าขยับ' }))
  await moves(calm)
  expect(asked.length > 0, 'played without the file')
  await calm.context().close()
})

await step('a phone that saves data is not sent the loop by itself', async () => {
  const saver = await h.signedIn(E2E_ATHLETE), asked = []
  await saver.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
  saver.on('request', request => { if (request.url().endsWith('.mp4')) asked.push(request.url()) })
  await start(saver)
  await saver.waitForTimeout(600)
  expect(asked.length === 0, 'it was sent the loop')
  await saver.context().close()
})

await step('a phone that cannot play the loop keeps the still picture and the session', async () => {
  const old = await h.signedIn(E2E_ATHLETE)
  await old.route(LOOPS, route => route.fulfill({ contentType: 'video/mp4', body: 'not a video' }))
  await start(old)
  await old.waitForFunction(() => !document.querySelector('video'), null, { timeout: 8000 })
  const still = await old.locator('.ty-demo-img img').boundingBox()
  expect(still.width > 100 && still.height > 90, 'no still picture')
  await tap(old.locator('.ty-play'))
  await visible('หยุดชั่วคราว', old)
  await old.context().close()
})

await h.finish()
