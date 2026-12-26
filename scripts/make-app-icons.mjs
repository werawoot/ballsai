// Makes the home screen icons app/manifest.ts names, from the owner's logo (app/icon.png, 256 x 256):
//   node scripts/make-app-icons.mjs
// from the repository root. The 512 px ones are enlarged from it, because no larger file of the logo is in the
// repository; run this again if the owner sends one. The "maskable" one is for Android, which cuts icons to its own
// shape: the ground runs to the edges and the mark sits inside the circle that is never cut (80% of the width).
import sharp from 'sharp'

const LOGO = 'app/icon.png'
const OUT = 'public/brand/'
const RIM = 28 // the logo's rounded corners and the light line along its edge
const SAFE = 0.8

const { data, info: { width: size } } = await sharp(LOGO).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
// The mark is everything clearly lighter than the ground, inside the rim.
const box = { left: size, top: size, right: 0, bottom: 0 }
for (let y = RIM; y < size - RIM; y++) for (let x = RIM; x < size - RIM; x++) {
  const at = (y * size + x) * 4
  if (data[at] + data[at + 1] + data[at + 2] <= 150) continue
  box.left = Math.min(box.left, x); box.right = Math.max(box.right, x)
  box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y)
}
const side = Math.ceil(Math.hypot(box.right - box.left, box.bottom - box.top) / SAFE)
const left = Math.round((side - box.left - box.right) / 2)
const top = Math.round((side - box.top - box.bottom) / 2)

// The ground: the logo's own shading from top to bottom, read beside the mark, stretched over the whole icon.
const column = await sharp(LOGO).removeAlpha().extract({ left: size - RIM + 6, top: RIM, width: 1, height: size - 2 * RIM })
  .extend({ top: top + RIM, bottom: side - top - size + RIM, extendWith: 'copy' }).png().toBuffer()
const ground = sharp(await sharp(column).resize(side, side, { fit: 'fill' }).blur(4).png().toBuffer())
// The logo over it, its edge faded out so no line shows where the two meet.
const soft = Buffer.from(`<svg width="${size}" height="${size}"><defs><filter id="f"><feGaussianBlur stdDeviation="6"/></filter></defs><rect x="${RIM - 4}" y="${RIM - 4}" width="${size - 2 * RIM + 8}" height="${size - 2 * RIM + 8}" rx="44" fill="#fff" filter="url(#f)"/></svg>`)
const logo = await sharp(LOGO).ensureAlpha().composite([{ input: soft, blend: 'dest-in' }]).png().toBuffer()
const maskable = await ground.composite([{ input: logo, left, top }]).png().toBuffer()

const save = (image, name) => image.png({ compressionLevel: 9, palette: true, quality: 95, dither: 1 }).toFile(OUT + name).then(({ width, size: bytes }) => console.log(`${OUT}${name} ${width} px, ${Math.round(bytes / 1024)} KB`))
await save(sharp(LOGO).resize(192), 'app-192.png')
await save(sharp(LOGO).resize(512, 512, { kernel: 'lanczos3' }), 'app-512.png')
await save(sharp(maskable).resize(512, 512, { kernel: 'lanczos3' }), 'app-maskable-512.png')
