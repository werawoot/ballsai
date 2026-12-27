import type { SupabaseClient } from '@supabase/supabase-js'

// The training reminder on this phone (owner, 27 Dec 2026; ADR-017 decision 21, sql/129). Who may have one, when it goes
// out and when it pauses are the database's rules; here is what the phone does.

export type Reminder = {
  /** Under 11 only the guardian turns it on, on their own phone. */
  role: 'self' | 'guardian' | 'guardian_first' | 'none'
  key: string | null
  at: string | null
  paused: boolean
}
export const REMINDER_DEFAULT = '17:00'
/** Every half hour from 07:00 to 19:30, as sql/129 allows. */
export const REMINDER_TIMES = Array.from({ length: 26 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

const NOT_YET = ['PGRST202', '42883']
/** Null when there is none to show: before sql/129, or when the read fails. */
export async function fetchReminder(client: SupabaseClient, athleteId: string): Promise<Reminder | null> {
  const { data, error } = await client.rpc('my_training_reminder', { p_athlete_id: athleteId })
  if (error && !NOT_YET.includes(error.code ?? '')) console.error(JSON.stringify({ level: 'error', event: 'training_reminder_failed', code: error.code ?? null }))
  return error ? null : data as Reminder | null
}

/** What this browser can do: remind, only after a yes was refused, or not at all (an iPhone before the app is on its
 * home screen, a browser inside LINE). */
export type PhoneState = 'granted' | 'default' | 'denied' | 'none'
export const phoneState = (): PhoneState => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? Notification.permission : 'none'

export type Words = { title: string; body: string; lang: string; to: string }
type Phone = { key: string; words: Words }

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), letter => letter.charCodeAt(0))
const sameKey = (kept: ArrayBuffer | null | undefined, key: Uint8Array) => { const old = kept && new Uint8Array(kept); return Boolean(old) && old!.length === key.length && old!.every((byte, i) => byte === key[i]) }

/** This phone's address at its push service, made now if it has none. */
async function addressOf({ key, words }: Phone): Promise<string> {
  await navigator.serviceWorker.register(`/push-sw.js?${new URLSearchParams(words)}`)
  const { pushManager } = await navigator.serviceWorker.ready
  const ours = bytes(key)
  let kept = await pushManager.getSubscription()
  if (kept && !sameKey(kept.options.applicationServerKey, ours)) { await kept.unsubscribe(); kept = null }
  return (kept ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ours })).endpoint
}

// Whose reminders this phone was last given to: one phone, two accounts, and only the last is reminded here.
const KEY = 'doensai.push'
const noted = () => { try { return window.localStorage.getItem(KEY) } catch { return null } }
const note = (value: string) => { try { window.localStorage.setItem(KEY, value) } catch { /* it is only saved again next time */ } }

type Save = { client: SupabaseClient; userId: string; athleteId: string; at: string }
async function save({ client, userId, athleteId, at }: Save, endpoint: string | null): Promise<Reminder> {
  const { data, error } = await client.rpc('save_training_reminder', { p_athlete_id: athleteId, p_at: at, p_endpoint: endpoint })
  if (error) throw error
  if (endpoint) note(`${userId} ${endpoint}`)
  return data as Reminder
}

/** From a tap: asks the phone, then saves. 'denied' when the person or the phone says no. */
export async function turnOn(phone: Phone, what: Save): Promise<Reminder | 'denied'> {
  // Asked before anything is awaited: an iPhone takes the question only straight from a tap.
  if (await Notification.requestPermission() !== 'granted') return 'denied'
  return save(what, await addressOf(phone))
}

/** A new time, or on again after a pause; the phones stay as they are. */
export const changeTime = (what: Save) => save(what, null)

export async function turnOff(client: SupabaseClient, athleteId: string): Promise<Reminder> {
  const { data, error } = await client.rpc('stop_training_reminder', { p_athlete_id: athleteId })
  if (error) throw error
  return data as Reminder
}

/** On a visit, where it is on and this phone has said yes: a phone whose address changed, or that another account used
 * since, is given back. Silent, and nothing is sent when all is as it was. */
export async function keepPhone(phone: Phone, what: Save): Promise<void> {
  const endpoint = await addressOf(phone)
  if (noted() !== `${what.userId} ${endpoint}`) await save(what, endpoint)
}

/** Signing out: this phone stops reminding. Its address dies, and the database drops it at the next answer. */
export async function forgetPhone(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const kept = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription()
  await kept?.unsubscribe()
}
