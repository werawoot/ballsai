// Somebody who comes back on a slow connection (26 Dec 2026): the scripts are in the browser's cache already and the
// page itself arrives in pieces. React starts before the last piece is there, and has to take over the page the
// server sent. If it draws the page again instead, whatever was typed until then is lost (docs/e2e.md, "Findings
// (26 Dec 2026)"; fixed in the React of Next 16.2 and later). Each page here stops once after every one of its pieces. Set-up: docs/e2e.md.
import http from 'node:http'
import { bangkokToday, E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { BASE, state, step, expect } = h
const app = new URL(BASE)
const SLOW = 'http://localhost:3101'

// The app through a slow connection: all as it is, but the page itself waits after `stopAfter` pieces until goOn().
// First comes everything up to the script that starts React; each data script after that is one piece. Next 16 puts all of
// the page's data into one script when the server has it at once; a server still at work sends it in several. So it is cut here
// into as many as Next 15.5 sent after the first, at the ends of its lines, where the stream itself may be cut.
const PIECES = 16
const cut = script => {
  const [, json] = /^<script>self\.__next_f\.push\((\[1,"[\s\S]*"\])\)<\/script>$/.exec(script) ?? []
  if (!json) return [script]
  const lines = JSON.parse(json)[1].split(/(?<=\n)/), size = Math.ceil(lines.length / PIECES)
  return Array.from({ length: Math.ceil(lines.length / size) }, (_, i) => `<script>self.__next_f.push(${JSON.stringify([1, lines.slice(i * size, (i + 1) * size).join('')]).replace(/</g, '\\u003c')})</script>`)
}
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
    const data = page.slice(reactStarts).split(/(?<=<\/script>)/).flatMap(cut)
    pieces = page.includes('id="_R_"') ? data.length : 0
    if (stopAfter === null) { answer.end(page.slice(0, reactStarts) + data.join('')); return }
    answer.write(page.slice(0, reactStarts) + data.splice(0, stopAfter).join(''))
    await new Promise(resolve => { goOn = resolve })
    answer.end(data.join(''))
  }).on('error', () => answer.destroy()))
}).listen(3101)

const day = bangkokToday()
state.tables.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: [0, 2, 4], start_date: day, status: 'active', created_at: day }]
state.tables.training_checkins = [{ id: 'c1', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: day, drills_done: 7, seconds_trained: 600, effort: 2, created_at: day }]
const tab = await h.signedIn(E2E_ATHLETE)
const reactStarted = () => tab.waitForFunction(() => Object.keys(document).some(key => key.startsWith('__reactContainer')), null, { timeout: 2000 }).then(() => true, () => false)
const takenOver = () => tab.waitForFunction(() => Object.keys(document.querySelector('main a, main button') ?? {}).some(key => key.startsWith('__reactProps')), null, { timeout: 10000 })

for (const path of ['/training/u10-foundation-01', '/progress']) {
  await step(`${path} is never drawn twice, wherever it stops on the way`, async () => {
    stopAfter = null
    h.expectLoad()
    await tab.goto(SLOW + path, { waitUntil: 'networkidle' }) // the first visit, which fills the cache
    const total = pieces
    expect(total > 10, `the page came in ${total} pieces: how Next sends a page has changed, and this no longer tests it`)
    const drawnTwice = []
    let early = 0 // how often React began before the last piece: without that nothing is tested
    for (stopAfter = 0; stopAfter < total; stopAfter++) {
      const errors = h.pageErrors.length
      h.expectLoad()
      await tab.goto(SLOW + path, { waitUntil: 'commit' })
      await tab.locator('main').waitFor()
      await tab.evaluate(() => { window.sent = document.querySelector('main') })
      // It goes as far as it can with what is there; before the first pieces it may not begin at all.
      if (await reactStarted()) early++
      await tab.waitForTimeout(200)
      goOn()
      await tab.waitForLoadState('load')
      await takenOver()
      if (h.pageErrors.length > errors || !(await tab.evaluate(() => window.sent.isConnected))) drawnTwice.push(stopAfter)
    }
    expect(drawnTwice.length === 0, `drawn twice when it stopped after piece ${drawnTwice.join(', ')} of ${total}`)
    expect(early > 4, `React began early in ${early} of ${total} only: this no longer tests it`)
  })
}

slow.close()
await h.finish()
