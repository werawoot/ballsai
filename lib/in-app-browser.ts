// The browsers built into chat and social apps. Google refuses to sign anyone in inside them
// (disallowed_useragent) and Facebook does on Android, so /login sends those people to the phone's own
// browser, or to the email code, which works anywhere (docs/research/in-app-browsers-2026-12-25.md). Told
// apart by the user agent alone; an app not named here simply gets the ordinary page.
export type InAppBrowser = 'line' | 'other'

const OTHER_APPS = /FBAN|FBAV|FB_IAB|Instagram|BytedanceWebview|musical_ly/

export function inAppBrowser(userAgent: string | null | undefined): InAppBrowser | null {
  if (!userAgent) return null
  if (/\bLine\/\d/.test(userAgent)) return 'line'
  return OTHER_APPS.test(userAgent) ? 'other' : null
}

/** LINE's own parameter: a link that carries it opens in the phone's browser. Any other app, and any
 * other browser, ignores it. */
export const OUTSIDE_PARAM = 'openExternalBrowser'

export function openOutside(url: string): string {
  if (new RegExp(`[?&]${OUTSIDE_PARAM}=`).test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}${OUTSIDE_PARAM}=1`
}
