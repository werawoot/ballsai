import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import manifest from '@/app/manifest'
import { installWay } from '@/lib/install-app'
import th from '@/messages/th.json'

// DOENSAI on the phone's home screen (owner, 26 Dec 2026; docs/research/home-screen-install-2026-12-26.md).
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/137.0.0.0 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36'
const LINE_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0'
const APP_ON_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/137.0.0.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36'
const way = (userAgent: string, more = {}) => installWay({ userAgent, touchPoints: 5, installed: false, offered: false, ...more })

describe('what the phone is told about the app', () => {
  const app = manifest()

  it('opens on the person\'s own first page, in a window of its own', () => {
    expect(app).toMatchObject({ id: '/', name: 'DOENSAI', short_name: 'DOENSAI', start_url: '/profile', scope: '/', display: 'standalone', lang: 'th' })
    expect(app.description).toBe(th.meta.description)
  })

  it('has the two sizes Chrome asks for and one Android may cut to its own shape, each as large as it says', () => {
    expect(app.icons?.map(icon => `${icon.sizes} ${icon.purpose ?? 'any'}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
    for (const icon of app.icons ?? []) {
      const png = readFileSync(new URL(`../public${icon.src}`, import.meta.url))
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.src).toBe(icon.sizes)
      // Chrome fetches one of them on a person's first visit, on mobile data.
      expect(png.length, icon.src).toBeLessThan(60_000)
    }
  })
})

describe('how this phone can keep it', () => {
  it('is the browser\'s own prompt on Android once it offers one, and its menu until then', () => {
    expect(way(ANDROID, { offered: true })).toBe('prompt')
    expect(way(ANDROID)).toBe('menu')
  })

  it('is the share button on an iPhone or iPad, whichever browser', () => {
    for (const agent of [SAFARI, CHROME_IOS, IPAD]) expect(way(agent), agent).toBe('ios')
  })

  it('is nothing where it cannot work or is not needed', () => {
    expect(way(LINE_IOS)).toBeNull()
    expect(way(APP_ON_ANDROID)).toBeNull()
    expect(way(WINDOWS, { offered: true })).toBeNull()
    expect(way(IPAD, { touchPoints: 0 })).toBeNull() // a Mac
    expect(way(ANDROID, { installed: true, offered: true })).toBeNull()
    expect(way(SAFARI, { installed: true })).toBeNull()
    // Before iOS 16.4 only Safari could add to the home screen.
    expect(way(CHROME_IOS.replace('18_5', '15_8'))).toBeNull()
    expect(way(SAFARI.replace('18_5', '15_8'))).toBe('ios')
  })
})

describe('the browser\'s prompt', () => {
  const kept = new Map<string, string>()
  let page: EventTarget
  let app: typeof import('@/lib/install-app')
  const offer = () => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}) })
    page.dispatchEvent(event)
    return event
  }
  beforeEach(async () => {
    kept.clear()
    vi.resetModules()
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } })
    vi.stubGlobal('navigator', { userAgent: ANDROID, maxTouchPoints: 5 })
    page = new EventTarget()
    app = await import('@/lib/install-app')
    app.listenForInstall(page)
  })

  it('waits for our button instead of appearing over what the person is doing', () => {
    const seen = vi.fn()
    app.watchInstall(seen)
    const event = offer()
    expect(event.defaultPrevented).toBe(true)
    expect(event.prompt).not.toHaveBeenCalled()
    expect(seen).toHaveBeenCalledOnce()
    expect(app.currentInstallWay()).toBe('prompt')
  })

  it('is asked once; after a "no" the menu is still there', async () => {
    const event = offer()
    await app.askToInstall()
    await app.askToInstall()
    expect(event.prompt).toHaveBeenCalledOnce()
    expect(app.currentInstallWay()).toBe('menu')
  })

  it('is not offered again once installed or closed, on this phone', async () => {
    offer()
    page.dispatchEvent(new Event('appinstalled'))
    expect(app.currentInstallWay()).toBeNull()
    vi.resetModules()
    expect((await import('@/lib/install-app')).currentInstallWay()).toBeNull()
  })

  it('stays closed for this visit even where the phone keeps nothing', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), get localStorage() { throw new Error('blocked') } })
    expect(app.currentInstallWay()).toBe('menu')
    app.hideInstall()
    expect(app.currentInstallWay()).toBeNull()
  })
})
