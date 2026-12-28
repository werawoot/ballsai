// Where the training comes from (owner, 28 Dec 2026): /about reached from the home page and from the drills, the old
// address, both languages, on a phone and on a wide screen. Set-up as athlete-flow.mjs; docs/e2e.md.
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { step, expect, go, visible, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const fits = async (page, where) => { const [wide, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); expect(wide <= screen, `${where}: ${wide}px on a ${screen}px screen`) }

const guest = await h.guest()
await step('the home page leads to it on a phone, without signing in', async () => {
  await go('/', guest)
  await guest.locator('footer a[href="/about"]').click()
  await guest.waitForURL('**/about')
  await visible('ความรู้มาจากใคร', guest)
  await fits(guest, '/about')
  await audit('/about', guest)
  await guest.screenshot({ path: `${OUT}about.png`, fullPage: true })
})

await step('each study opens its original in a new tab, and every picture is there', async () => {
  const links = await guest.locator('.ab-study a').evaluateAll(all => all.map(a => [a.target, a.rel, a.protocol]))
  expect(links.length === 4 && links.every(([target, rel, protocol]) => target === '_blank' && rel.includes('noreferrer') && protocol === 'https:'), JSON.stringify(links))
  for (const image of await guest.locator('.ab-pics img').all()) await image.scrollIntoViewIfNeeded()
  await guest.waitForFunction(() => [...document.querySelectorAll('.ab-pics img')].every(image => image.naturalWidth > 0))
})

await step("a parent's question opens on a tap", async () => {
  const question = guest.locator('.ab-faq details').first()
  await question.locator('summary').click()
  expect(await question.locator('p').isVisible(), 'the answer stays closed')
})

await step('the old address and the drills lead to it too', async () => {
  await go('/impact', guest)
  expect(new URL(guest.url()).pathname === '/about', guest.url())
  await go('/training?tab=skills', guest)
  await guest.locator('a.tg-from').click()
  await guest.waitForURL('**/about')
})

await step('it reads in English and fits a small phone and a wide screen', async () => {
  await guest.locator('.bds-lang-switch').click()
  await visible('Whose knowledge it is', guest)
  await audit('/about (English)', guest)
  for (const [width, height] of [[320, 640], [1280, 860]]) {
    await guest.setViewportSize({ width, height })
    await fits(guest, `/about at ${width}`)
  }
  await guest.screenshot({ path: `${OUT}about-wide-en.png`, fullPage: true })
})

await h.finish()
