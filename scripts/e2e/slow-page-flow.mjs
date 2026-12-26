// Somebody who comes back on a slow connection (26 Dec 2026): the scripts are in the browser's cache already and the
// page itself arrives in pieces. React starts before the last piece is there, and has to take over the page the
// server sent. If it draws the page again instead, whatever was typed until then is lost
// (scripts/patch-react-hydration.cjs). Each page here stops once after every one of its pieces. Set-up: docs/e2e.md.
import http from 'node:http'
import { bangkokToday, E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect } = h
const app = new URL(BASE)
const SLOW = 'http://localhost:3101'

// The app through a slow connection: all as it is, but the page itself waits after `stopAfter` pieces until goOn().
// First comes everything up to the script that starts React; each data script after that is one piece.
let stopAfter = null
let pieces = 0
let goOn = () => {}
const slow = http.createServer((ask, answer) => {
  const headers = { ...ask.headers, 'accept-encoding': 'identity' }
  // A connection of its own for each request: one kept open can be closed by the app just as it is used again.
  ask.pipe(http.request({ agent: false, hostname: app.hostname, port: app.port, path: ask.url, method: ask.method, headers }, async got => {
    answer.writeHead(got.statusCode, got.headers)
    // Not every HTML answer is the page: the scripts Vercel adds get a 404 page here.
    if (ask.headers['sec-fetch-dest'] !== 'document') { got.pipe(answer); return }
    const page = Buffer.concat(await got.toArray()).toString()
    const reactStarts = page.indexOf('</script>', page.indexOf('id="_R_"')) + '</script>'.length
    const data = page.slice(reactStarts).split(/(?<=<\/script>)/)
    pieces = page.includes('id="_R_"') ? data.length : 0
    if (stopAfter === null) { answer.end(page); return }
    answer.write(page.slice(0, reactStarts) + data.splice(0, stopAfter).join(''))
    await new Promise(resolve => { goOn = resolve })
    answer.end(data.join(''))
  }).on('error', () => answer.destroy()))
}).listen(3101)

const day = bangkokToday()
state.tables.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: [0, 2, 4], start_date: day, status: 'active', created_at: day }]
state.tables.training_checkins = [{ id: 'c1', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: day, drills_done: 7, seconds_trained: 600, effort: 2, created_at: day }]
const tab = await h.signedIn(E2E_ATHLETE)
const reactStarted = () => tab.waitForFunction(() => Object.keys(document).some(key => key.startsWith('__reactContainer')), null, { timeout: 10000 })
const takenOver = () => tab.waitForFunction(() => Object.keys(document.querySelector('main a, main button') ?? {}).some(key => key.startsWith('__reactProps')), null, { timeout: 10000 })

for (const path of ['/training/u10-foundation-01', '/progress']) {
  await step(`${path} is never drawn twice, wherever it stops on the way`, async () => {
    stopAfter = null
    h.expectLoad()
    await tab.goto(SLOW + path, { waitUntil: 'networkidle' }) // the first visit, which fills the cache
    const total = pieces
    expect(total > 4, `the page came in ${total} pieces: how Next sends a page has changed, and this no longer tests it`)
    const drawnTwice = []
    for (stopAfter = 0; stopAfter < total; stopAfter++) {
      const errors = h.pageErrors.length
      h.expectLoad()
      await tab.goto(SLOW + path, { waitUntil: 'commit' })
      await tab.locator('main').waitFor()
      await tab.evaluate(() => { window.sent = document.querySelector('main') })
      await reactStarted()
      await tab.waitForTimeout(200) // it goes as far as it can with what is there
      goOn()
      await tab.waitForLoadState('load')
      await takenOver()
      if (h.pageErrors.length > errors || !(await tab.evaluate(() => window.sent.isConnected))) drawnTwice.push(stopAfter)
    }
    expect(drawnTwice.length === 0, `drawn twice when it stopped after piece ${drawnTwice.join(', ')} of ${total}`)
  })
}

slow.close()
await h.finish()
