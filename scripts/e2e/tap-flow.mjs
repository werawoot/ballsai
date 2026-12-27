// A tap answers at once (owner, 26 Dec 2026): on a slow connection the tapped link and the line at the top say so until
// the page arrives, on a page without the bottom bar too. Then the printed season card on /card, before it exists.
// Set-up as athlete-flow.mjs; docs/e2e.md.
import { E2E_ATHLETE } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { step, expect, go, visible, audit } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
// Every page the browser asks for waits this long on the way: a phone on a weak signal.
const SLOW = 1200
const slow = tab => tab.route(url => url.searchParams.has('_rsc'), async route => { await new Promise(resolve => setTimeout(resolve, SLOW)); await route.continue().catch(() => {}) })
const says = tab => tab.evaluate(() => ({ mark: document.querySelectorAll('a[data-going]').length, line: document.querySelector('.bds-route-progress')?.classList.contains('is-loading') ?? null }))
const hydrated = link => link.evaluate(element => new Promise(resolve => { const check = () => Object.keys(element).some(key => key.startsWith('__reactProps')) ? resolve() : setTimeout(check, 50); check() }))

const guest = await h.guest()
await slow(guest)
await step('on a page without a bar, the tapped link and the line answer within a tenth of a second', async () => {
  await go('/login', guest)
  const link = guest.locator('a[href="/privacy"], a[href="/terms"]').first()
  await hydrated(link)
  await link.click({ noWaitAfter: true })
  await guest.waitForTimeout(100)
  const now = await says(guest)
  expect(now.mark === 1 && now.line === true, JSON.stringify(now))
  await guest.waitForURL(url => url.pathname !== '/login')
  await guest.waitForTimeout(600)
  const after = await says(guest)
  expect(after.mark === 0 && after.line !== true, `still going: ${JSON.stringify(after)}`)
})

const page = await h.signedIn(E2E_ATHLETE)
await step('the printed season card is told as coming, a sample, with nothing to buy', async () => {
  await go('/card', page)
  const card = page.locator('.sc')
  await card.scrollIntoViewIfNeeded()
  await page.waitForFunction(() => document.querySelector('.sc img')?.naturalWidth > 0)
  for (const part of ['เร็ว ๆ นี้', 'ภาพตัวอย่าง', 'ฟังก์ชันนี้จะมาเร็ว ๆ นี้', 'การซื้อการ์ดไม่ทำให้คะแนนเพิ่ม']) expect((await card.innerText()).includes(part), part)
  expect(await card.locator('a, button').count() === 0, 'something to press')
  await audit('/card (printed card)', page)
  await card.screenshot({ path: `${OUT}season-cards.png` })
  await page.screenshot({ path: `${OUT}card.png`, fullPage: true })
})

await step('a tab that changes only the query answers too', async () => {
  await slow(page)
  const tab = page.locator('.cd-tabs a').nth(1)
  await hydrated(tab)
  await tab.click({ noWaitAfter: true })
  await page.waitForTimeout(100)
  expect((await says(page)).mark === 1, 'the tapped tab does not answer')
  await page.waitForURL(url => url.searchParams.get('tab') === 'collection')
  await page.waitForTimeout(400)
  expect((await says(page)).mark === 0, 'still going')
  await visible('คอลเลกชัน', page)
})

await h.finish()
