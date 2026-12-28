// Makes the phone versions of the page photos (lib/stock-photos.ts, smallPhoto) and the three poses
// of the training illustration. Run it after adding or changing one of those files:
//   node scripts/make-small-photos.mjs
// from the repository root. sharp comes with next (an optional dependency), so npm install is enough.
// The wide files stay the originals; only the files written here are replaced.
import { readdirSync, statSync } from 'node:fs'
import sharp from 'sharp'

const PHOTOS = 'public/photos/'
// Full-page scenes are already blurred: few pixels, but smooth ones, or the blocks show.
const BLURRED = /^(backdrop|page-login-scene)/
// Where the subject of a photo is, when it is not the middle (0 left, 1 right).
const SUBJECT = { 'head-corner-flag': 0.7, 'head-ball-dew': 0.7 }
// Wide on a phone too, with something to see at both ends: pitch lines, or a pair of floodlights.
const WHOLE = /^(card-pitch-overhead|head-floodlight-pair|head-pitch-floodlit)/
// Fill a phone's screen, or show people: more pixels.
const LARGE = { 'login-athletes-owner': 760, 'head-training-pitch': 900, 'page-net-sunset': 900 }

const heads = readdirSync(PHOTOS).filter(file => /^(stadium|head|page|card|backdrop|login)-.*\.webp$/.test(file) && !file.endsWith('-sm.webp'))
const report = (from, to) => console.log(`${to.split('/').pop().padEnd(34)} ${Math.round(statSync(from).size / 1024)} KB -> ${Math.round(statSync(to).size / 1024)} KB`)

for (const file of heads) {
  const name = file.replace('.webp', '')
  const { width, height } = await sharp(PHOTOS + file).metadata()
  // A phone shows the middle of a wide photo: keep the full height and a 5:4 slice around the subject.
  const slice = WHOLE.test(file) ? width : Math.min(width, Math.round(height * 1.25))
  const left = Math.round((width - slice) * (SUBJECT[name] ?? 0.5))
  const tall = BLURRED.test(file) || WHOLE.test(file) ? 480 : Math.min(height, LARGE[name] ?? 640)
  const out = `${PHOTOS}${name}-sm.webp`
  await sharp(PHOTOS + file).extract({ left, top: 0, width: slice, height }).resize({ height: tall }).webp({ quality: BLURRED.test(file) ? 80 : 50, effort: 6 }).toFile(out)
  report(PHOTOS + file, out)
}

// The illustration is three pictures side by side: today, run (not shown any more), win. Same size in pixels, one file a pose.
const sheet = 'public/training/stadium.webp'
const { width, height } = await sharp(sheet).metadata()
const pose = Math.floor(width / 3)
for (const [index, name] of [[0, 'today'], [2, 'win']]) {
  const out = `public/training/stadium-${name}.webp`
  await sharp(sheet).extract({ left: index * pose, top: 0, width: pose, height }).webp({ quality: 78, effort: 6 }).toFile(out)
  report(sheet, out)
}
