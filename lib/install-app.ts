import { inAppBrowser } from './in-app-browser'

// Keeping DOENSAI on the phone's home screen (owner, 26 Dec 2026; T71), and how this phone can do it
// (docs/research/home-screen-install-2026-12-26.md). Android's browsers hand the page a prompt of their own;
// an iPhone has none, so the page names the buttons to press.
export type InstallWay = 'prompt' | 'menu' | 'ios'
type Phone = { userAgent: string; touchPoints: number; installed: boolean; offered: boolean }

/** Before iOS 16.4 only Safari itself could add a page to the home screen, not the other browsers on an iPhone. */
function cannotAdd(userAgent: string) {
  const [, major, minor] = / OS (\d+)_(\d+)/.exec(userAgent)?.map(Number) ?? []
  return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo/.test(userAgent) && (major < 16 || (major === 16 && minor < 4))
}

/** Null where there is nothing to offer: it is already open from the home screen, it is inside LINE or
 * another app, which cannot install anything, or it is a computer. */
export function installWay({ userAgent, touchPoints, installed, offered }: Phone): InstallWay | null {
  if (installed || inAppBrowser(userAgent) || /; wv\)/.test(userAgent)) return null
  if (/Android/.test(userAgent)) return offered ? 'prompt' : 'menu'
  // An iPad calls itself a Mac; a Mac has no touch screen.
  const apple = /iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
  return apple && /Safari\//.test(userAgent) && !cannotAdd(userAgent) ? 'ios' : null
}

/** Opened from an iPhone's home screen: only Apple's browser engine has `standalone`. */
export const onIphoneHomeScreen = () => (navigator as { standalone?: boolean }).standalone === true
const openedFromHomeScreen = () => onIphoneHomeScreen() || window.matchMedia('(display-mode: standalone)').matches

const KEY = 'doensai.install'
let prompt: (Event & { prompt: () => Promise<unknown> }) | null = null
let closed = false
const watchers = new Set<() => void>()
const changed = () => watchers.forEach(watch => watch())
export const watchInstall = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch) } }

/** The browser offers its prompt once, on whatever page is open then, so every page listens
 * (components/KeepInstallPrompt.tsx). It waits for our button: nothing appears over a child's training. */
export function listenForInstall(page: EventTarget) {
  page.addEventListener('beforeinstallprompt', event => { event.preventDefault(); prompt = event as typeof prompt; changed() })
  page.addEventListener('appinstalled', hideInstall)
}

export function currentInstallWay(): InstallWay | null {
  try { closed ||= window.localStorage.getItem(KEY) !== null } catch { /* storage blocked: closed for this visit only */ }
  if (closed) return null
  return installWay({ userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints, installed: openedFromHomeScreen(), offered: prompt !== null })
}

/** The browser's own question. It can be asked once; after a "no" its menu is still there. */
export async function askToInstall() {
  const asked = prompt
  prompt = null
  await asked?.prompt()
  changed()
}

/** Installed, or closed by the person: not offered again on this phone. */
export function hideInstall() {
  closed = true
  try { window.localStorage.setItem(KEY, 'closed') } catch { /* as above */ }
  changed()
}
