// Makes the picture a shared link shows in LINE, Facebook and other chats: app/opengraph-image.jpg
// (1200 x 630; Next.js adds it to every page). A licensed photo of an empty pitch, no person in it
// (docs/photo-credits.md), our logo, and words the home page already says. Run it after changing them:
//   PLAYWRIGHT_MODULE=$(npm root -g)/playwright/index.mjs node scripts/make-share-image.mjs
// from the repository root. A browser draws it, because Thai needs real text shaping.
import { readFileSync, statSync } from 'node:fs'
import sharp from 'sharp'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const OUT = 'app/opengraph-image.jpg'
const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`
const font = (script, weight, range) => `@font-face{font-family:Plex;font-weight:${weight};unicode-range:${range};src:url(${data(`node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-${script}-${weight}-normal.woff2`, 'font/woff2')})}`
const fonts = [600, 700].flatMap(weight => [font('thai', weight, 'U+0E00-0E7F'), font('latin', weight, 'U+0000-00FF')]).join('')

const page = `<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box;margin:0}
body{background:linear-gradient(100deg,rgba(11,18,32,.93) 0%,rgba(11,18,32,.72) 48%,rgba(11,18,32,.3) 100%),url(${data('public/photos/card-pitch-overhead.webp', 'image/webp')}) center/cover;color:#fff;font:600 40px/1.4 Plex;height:630px;overflow:hidden;position:relative;width:1200px}
.brand{align-items:center;display:flex;font-size:40px;font-weight:700;gap:18px;left:72px;position:absolute;top:58px}
.brand img{border-radius:18px;height:76px;width:76px}
.brand em{color:#16E06E;font-style:normal}
h1{font-size:124px;font-weight:700;left:68px;letter-spacing:-1px;line-height:1.2;position:absolute;top:166px}
p{left:72px;position:absolute;top:338px;width:640px}
b{align-items:center;background:#16E06E;border-radius:99px;bottom:60px;color:#0B1220;display:flex;font-size:36px;font-weight:700;height:76px;left:72px;padding:0 40px;position:absolute}
.ring{align-items:center;display:flex;flex-direction:column;height:380px;justify-content:center;position:absolute;right:72px;top:125px;width:380px}
.ring svg{inset:0;position:absolute}
.ring strong{font-size:190px;letter-spacing:-6px;line-height:.95}
.ring span{font-size:38px}
</style>
<div class="brand"><img src="${data('public/brand/doensai-mark.webp', 'image/webp')}"><span>DOENSAI<em>.com</em></span></div>
<h1>เก่งขึ้นทุกวัน</h1>
<p>ฝึกบอลตามทีละท่า<br>ลองได้เลย ไม่ต้องสมัคร</p>
<b>เริ่มฝึกฟรี</b>
<div class="ring"><svg viewBox="0 0 380 380"><circle cx="190" cy="190" r="172" fill="rgba(11,18,32,.5)" stroke="rgba(255,255,255,.35)" stroke-width="18"/><circle cx="190" cy="190" r="172" fill="none" stroke="#16E06E" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="72 100" transform="rotate(-90 190 190)"/></svg><strong style="position:relative">15</strong><span style="position:relative">นาทีต่อวัน</span></div>`

const browser = await chromium.launch()
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await tab.setContent(page, { waitUntil: 'load' })
await tab.evaluate(() => document.fonts.ready)
await sharp(await tab.screenshot()).jpeg({ quality: 84, mozjpeg: true }).toFile(OUT)
await browser.close()
console.log(`${OUT} ${Math.round(statSync(OUT).size / 1024)} KB`)
