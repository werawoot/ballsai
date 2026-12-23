// Run against the local build in docs/e2e.md. No sign-in or native share target.
import assert from 'node:assert/strict'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ locale: 'th-TH', isMobile: true, hasTouch: true })
  page.setDefaultTimeout(5000)
  const button = name => page.getByRole('button', { name, exact: true })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: data => data.files?.[0]?.type === 'image/png' })
    Object.defineProperty(navigator, 'share', { value: async ({ files }) => {
      const file = files[0]
      const image = await createImageBitmap(file)
      window.shared = [file.name, image.width, image.height]
      image.close()
    } })
  })
  await page.goto((process.env.E2E_BASE_URL || 'http://localhost:3100') + '/training/try', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /18 ปีขึ้นไป/ }).click()
  await page.getByRole('button', { name: /ฟิตขึ้น/ }).click()
  await button('เปลี่ยนเป็นฝึกกับลูกบอล').click()
  await button('เปลี่ยนเป็นวอร์มอัพ').click()
  await button('เริ่มฝึก').click()
  for (const [width, height] of [[320,568], [375,667], [390,844], [430,932]]) {
    await page.setViewportSize({ width, height })
    const end = await button('จบการฝึกวันนี้').boundingBox()
    assert.ok(end.y + end.height <= height, 'finish control clipped at ' + width)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1000)
  await button('เริ่ม').click()
  const remaining = async () => Number((await page.getByRole('timer').getAttribute('aria-label')).match(/\d+/)[0])
  const initial = await remaining()
  await page.clock.fastForward(15000)
  await button('พัก').click()
  assert.equal(await remaining(), initial - 15)
  await page.clock.fastForward(30000)
  assert.equal(await remaining(), initial - 15)
  await button('ฝึกต่อ').click()
  await page.clock.fastForward((initial - 15 + 2) * 1000)
  await button('ข้ามท่านี้').click()
  await button('จบการฝึกวันนี้').click()
  const elapsed = await page.locator('.ty-mega').innerText()
  const [m, s] = elapsed.split(':').map(Number)
  assert.equal(m * 60 + s, initial + 2)
  await page.clock.resume()
  for (const [shape, file, height] of [['portrait', 'story', 1920], ['square', 'square', 1080]]) {
    if (shape === 'square') await page.locator('select').selectOption(shape)
    await button('แชร์รูปการ์ด').click()
    await page.waitForFunction(h => window.shared?.[2] === h, height)
    assert.deepEqual(await page.evaluate(() => window.shared), ['doensai-' + file + '.png', 1080, height])
  }
  console.log('PASS adult trial, four screens, delayed timer, pause, skip and both PNG shares')
} finally {
  await browser.close()
}
