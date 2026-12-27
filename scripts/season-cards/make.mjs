// Draws public/photos/season-cards-{th,en}.webp, the sample of the printed season cards on /card (owner,
// 26 Dec 2026). One made-up player over three seasons: the numbers are invented and every card says "sample".
// The photos are licensed (docs/photo-credits.md), of an adult, cropped above the boots so no brand shows.
//
//   node scripts/season-cards/make.mjs          # needs the network (Pexels), Playwright's Chromium and ffmpeg
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const WIDTH = 1600, HEIGHT = 1000
const root = fileURLToPath(new URL('../../', import.meta.url)), work = mkdtempSync(join(tmpdir(), 'season-cards-'))
const data = (file, type) => `data:image/${type};base64,${readFileSync(file).toString('base64')}`
const photo = id => {
  const file = join(work, `${id}.jpg`)
  execFileSync('curl', ['-sf', '-o', file, `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1400`])
  return data(file, 'jpeg')
}
const SEASONS = [
  { year: 2026, rating: 61, skills: [58, 55, 62, 64, 51], played: [8, 3], photo: 7187829, crop: '185% auto; background-position: 62% 37%', colours: '#04351f, #0b7a45 40%, #16E06E 66%, #04351f', line: '#b9ffd9', ink: '#fff', tag: { th: 'ฤดูกาลแรก', en: 'First season' } },
  { year: 2027, rating: 73, skills: [70, 68, 74, 77, 60], played: [14, 9], photo: 7187824, crop: '140% auto; background-position: 50% 43%', colours: '#06172a, #1d5a86 40%, #8fcaf2 66%, #0a2034', line: '#e2f4ff', ink: '#fff', tag: { th: 'ฟอร์มกำลังมา', en: 'In form' } },
  { year: 2028, rating: 86, skills: [85, 82, 84, 90, 68], played: [18, 16], photo: 7187816, crop: '165% auto; background-position: 42% 50%', colours: '#2b1d05, #8a6112 38%, #ffd873 64%, #3a2807', line: '#fff0bd', ink: '#1d1303', tag: { th: 'นักกีฬายอดเยี่ยม', en: 'Player of the season' } },
]
const WORDS = { th: { name: 'ชื่อของคุณ', sample: 'ตัวอย่าง', played: (m, g) => `${m} นัด · ${g} ประตู` }, en: { name: 'Your name', sample: 'Sample', played: (m, g) => `${m} matches · ${g} goals` } }
const STYLE = `
  body { margin: 0 } .k { color: #fff; font-family: 'IBM Plex Sans Thai'; height: 504px; overflow: hidden; position: relative; width: 360px }
  .k > * { position: absolute } .weave { background: repeating-linear-gradient(122deg, #ffffff14 0 2px, transparent 2px 18px); inset: 0 }
  .photo, .photo::after { border-radius: 14px } .photo { inset: 14px 14px 150px } .photo::after { background: linear-gradient(#0007, transparent 34%, transparent 70%, #000a); content: ''; inset: 0; position: absolute }
  .frame { border: 2px solid var(--line); border-radius: 18px; inset: 8px; opacity: .85 }
  .rating, .year, .skills { font-family: Oswald; font-weight: 700 } .rating { font-size: 78px; left: 28px; line-height: 1; text-shadow: 0 3px 12px #0009; top: 18px } .rating small { display: block; font-size: 17px }
  .year { font-size: 15px; line-height: 1.2; right: 26px; text-align: right; text-shadow: 0 2px 8px #000a; top: 28px } .year b { color: var(--line); display: block; font-size: 30px }
  .tag { background: #0B1220; border: 1.5px solid var(--line); border-radius: 99px; bottom: 132px; color: var(--line); font-size: 15px; font-weight: 700; left: 50%; padding: 3px 16px; transform: translateX(-50%); white-space: nowrap }
  .name { bottom: 90px; color: var(--ink); font-size: 25px; font-weight: 700; left: 0; line-height: 1.2; right: 0; text-align: center }
  .skills { bottom: 40px; color: var(--ink); display: flex; font-size: 25px; justify-content: space-between; left: 22px; line-height: 1.05; right: 22px; text-align: center } .skills small { display: block; font-size: 11px }
  .foot { bottom: 17px; display: flex; font-size: 12px; font-weight: 600; justify-content: space-between; left: 24px; right: 24px }`
const face = (season, words, lang) => `<div class="k" style="background: linear-gradient(155deg, ${season.colours}); --line: ${season.line}; --ink: ${season.ink}"><div class="weave"></div><div class="photo" style="background: url(${photo(season.photo)}); background-size: ${season.crop}"></div><div class="frame"></div>
  <div class="rating">${season.rating}<small>MF</small></div><div class="year">DOENSAI<b>${season.year}</b></div><div class="tag">${season.tag[lang]}</div><div class="name">${words.name}</div>
  <div class="skills">${['PAC', 'SHO', 'PAS', 'DRI', 'DEF'].map((skill, i) => `<span>${season.skills[i]}<small>${skill}</small></span>`).join('')}</div><div class="foot"><span>${words.played(...season.played)}</span><span>${words.sample}</span></div></div>`

const pitch = join(work, 'pitch.jpg')
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', join(root, 'public/photos/head-pitch-floodlit.webp'), '-vf', `crop=1024:640:288:0,scale=${WIDTH}:${HEIGHT},gblur=sigma=5,eq=saturation=.8:brightness=-.04`, pitch])
const PAGE = `<link rel="stylesheet" href="/node_modules/@fontsource/ibm-plex-sans-thai/600.css"><link rel="stylesheet" href="/node_modules/@fontsource/ibm-plex-sans-thai/700.css"><link rel="stylesheet" href="/node_modules/@fontsource/oswald/700.css"><style>${STYLE}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><div id="cards"></div><canvas id="c" hidden></canvas>
<script type="module">import { stage } from '/scripts/season-cards/stage.js'; window.stage = (...all) => stage(document.getElementById('c'), ...all)</script>`
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' }
const server = createServer((req, res) => {
  const file = normalize(join(root, new URL(req.url, 'http://x').pathname))
  if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(PAGE) }
  if (!file.startsWith(root) || !TYPES[extname(file)] || !existsSync(file)) { res.writeHead(404); return res.end() }
  res.setHeader('content-type', TYPES[extname(file)]); res.end(readFileSync(file))
}).listen(0)
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ deviceScaleFactor: 3 })
page.on('pageerror', error => { console.error(error.message); process.exitCode = 1 })
await page.goto(`http://localhost:${server.address().port}`)
await page.waitForFunction(() => window.stage, null, { timeout: 15000 })
for (const lang of ['th', 'en']) {
  await page.evaluate(html => { document.getElementById('cards').innerHTML = html }, SEASONS.map(season => face(season, WORDS[lang], lang)).join(''))
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400)
  const faces = []
  for (const card of await page.locator('.k').all()) faces.push(`data:image/png;base64,${(await card.screenshot()).toString('base64')}`)
  const picture = join(work, `${lang}.png`)
  writeFileSync(picture, Buffer.from((await page.evaluate(all => window.stage(...all), [faces, data(pitch, 'jpeg'), WIDTH, HEIGHT])).split(',')[1], 'base64'))
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', picture, '-vf', 'scale=1120:-2:flags=lanczos', '-c:v', 'libwebp', '-q:v', '78', join(root, `public/photos/season-cards-${lang}.webp`)])
  console.log(`drew season-cards-${lang}.webp`)
}
await browser.close(); server.close(); rmSync(work, { recursive: true })
