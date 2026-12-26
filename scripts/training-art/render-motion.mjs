// Draws public/training/drills/<drill>.mp4 and its still picture <drill>.webp from motions.mjs. Run after changing
// a movement or the player:
//
//   node scripts/training-art/render-motion.mjs                  # every moving drill
//   node scripts/training-art/render-motion.mjs b1-sole-rolls    # one, or several with commas
//
// Needs what render.mjs needs (Playwright's Chromium and `three`), and ffmpeg with libx264 and libwebp on the
// computer that draws. The files are committed; the app never loads three.js. OUT=<folder> draws somewhere else.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { MOTIONS } from './motions.mjs'

const FRAMES_A_SECOND = 20
const root = fileURLToPath(new URL('../../', import.meta.url)), out = process.env.OUT || join(root, 'public/training/drills')
const names = process.argv[2]?.split(',') ?? Object.keys(MOTIONS)
for (const name of names) if (!MOTIONS[name]) throw new Error(`No movement called ${name}`)

const PAGE = `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<canvas id="c"></canvas><script type="module">import { render } from '/scripts/training-art/player.js'; window.draw = scene => render(document.getElementById('c'), scene)</script>`
const server = createServer((req, res) => {
  const path = normalize(join(root, new URL(req.url, 'http://x').pathname))
  if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(PAGE) }
  if (!path.startsWith(root) || !path.endsWith('.js') || !existsSync(path)) { res.writeHead(404); return res.end() }
  res.setHeader('content-type', 'text/javascript')
  res.end(readFileSync(path))
}).listen(0)
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage()
page.on('pageerror', error => { console.error(error.message); process.exitCode = 1 })
await page.goto(`http://localhost:${server.address().port}`)
await page.waitForFunction(() => window.draw, null, { timeout: 15000 })
const draw = async (scene, file) => writeFileSync(file, Buffer.from((await page.evaluate(scene => window.draw(scene), scene)).split(',')[1], 'base64'))
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args])

mkdirSync(out, { recursive: true })
for (const name of names) {
  const { seconds, still, at } = MOTIONS[name], frames = Math.round(seconds * FRAMES_A_SECOND), folder = mkdtempSync(join(tmpdir(), 'drill-'))
  for (let i = 0; i < frames; i++) await draw({ width: 960, height: 720, ...at((still + i / frames) % 1) }, join(folder, `${String(i).padStart(3, '0')}.png`))
  // The still is the loop's first frame, so nothing jumps when the loop starts. H.264 plays on every phone.
  ffmpeg('-i', join(folder, '000.png'), '-vf', 'scale=800:-2:flags=lanczos', '-c:v', 'libwebp', '-q:v', '72', join(out, `${name}.webp`))
  ffmpeg('-framerate', String(FRAMES_A_SECOND), '-i', join(folder, '%03d.png'), '-vf', 'scale=640:-2:flags=lanczos', '-c:v', 'libx264', '-crf', '31', '-preset', 'veryslow', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-an', '-map_metadata', '-1', '-movflags', '+faststart', join(out, `${name}.mp4`))
  rmSync(folder, { recursive: true })
  console.log(`drew ${name}: ${frames} frames`)
}
await browser.close()
server.close()
