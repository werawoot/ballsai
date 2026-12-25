import { describe, expect, it } from 'vitest'
import { inAppBrowser, openOutside } from '@/lib/in-app-browser'

// Google refuses sign-in inside an app's own browser (disallowed_useragent), and testers are invited
// through LINE (owner, 25 Dec 2026). /login has to know where it was opened to say so.
const LINE_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0'
const LINE_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155F Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.71 Mobile Safari/537.36 Line/14.9.1/IAB'
const FACEBOOK_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/468.0.0.0;FBBV/604]'
const MESSENGER_ANDROID = 'Mozilla/5.0 (Linux; Android 13; V2207 Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/460.0.0.0;]'
const INSTAGRAM_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 335.1.8.26.85 (iPhone14,5; iOS 17_5)'
const TIKTOK_ANDROID = 'Mozilla/5.0 (Linux; Android 13; CPH2387 Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36 trill_340 BytedanceWebview/d8a21c6'
const ORDINARY = {
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
}

describe('where the page was opened', () => {
  it('knows LINE on both kinds of phone', () => {
    expect(inAppBrowser(LINE_IPHONE)).toBe('line')
    expect(inAppBrowser(LINE_ANDROID)).toBe('line')
  })

  it('knows the other apps people open links in', () => {
    for (const agent of [FACEBOOK_IPHONE, MESSENGER_ANDROID, INSTAGRAM_IPHONE, TIKTOK_ANDROID]) expect(inAppBrowser(agent)).toBe('other')
  })

  it('leaves ordinary browsers alone, and a request that names none', () => {
    for (const agent of Object.values(ORDINARY)) expect(inAppBrowser(agent)).toBeNull()
    expect(inAppBrowser(null)).toBeNull()
    expect(inAppBrowser('')).toBeNull()
    expect(inAppBrowser('Mozilla/5.0 AirLine/2.0')).toBeNull()
  })
})

describe('a link LINE opens in the phone\'s own browser', () => {
  it('adds LINE\'s parameter once, whatever the address already carries', () => {
    expect(openOutside('https://doensai.com/training/try')).toBe('https://doensai.com/training/try?openExternalBrowser=1')
    expect(openOutside('/login?next=%2Fjoin%2Fabc')).toBe('/login?next=%2Fjoin%2Fabc&openExternalBrowser=1')
    expect(openOutside('/login?openExternalBrowser=1')).toBe('/login?openExternalBrowser=1')
  })
})
