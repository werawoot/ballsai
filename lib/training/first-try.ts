// The first try before signing up (owner, ADR-017 decision 3: "ฝึกก่อน สมัครทีหลัง"). Nothing is kept
// while a guest trains. Tapping "sign up" keeps this one result in the tab's sessionStorage: it
// survives the sign-in redirect, goes when the tab closes (a shared family phone), and is never
// sent until the person confirms it with their schedule (app/training/[programId]/start).
export type FirstTry = { programId: string; date: string; seconds: number; drills: number }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
// A getter, because reading window.sessionStorage itself throws where storage is blocked.
export type OpenStore = () => Store
export const tabStore: OpenStore = () => window.sessionStorage

const KEY = 'doensai.first-try'
const MAX_SECONDS = 14400 // SQL123's limit
const MAX_DRILLS = 50 // SQL63's limit
const within = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max

export function dropTry(open: OpenStore) {
  try { open().removeItem(KEY) } catch { /* storage blocked: nothing was kept */ }
}

/** Keeps a try with at least one finished drill; anything else forgets the one before it. */
export function keepTry(open: OpenStore, tried: FirstTry) {
  if (tried.drills < 1) return dropTry(open)
  try { open().setItem(KEY, JSON.stringify(tried)) } catch { /* storage blocked: sign-up still works */ }
}

/** Whether this tab holds a try at all: it does not follow someone into another browser. */
export function holdsTry(open: OpenStore): boolean {
  try { return open().getItem(KEY) !== null } catch { return false }
}

/** The kept try, only for this programme and this day, and only with numbers the database takes. */
export function readTry(open: OpenStore, programId: string, today: string): FirstTry | null {
  try {
    const tried = JSON.parse(open().getItem(KEY) ?? 'null') as FirstTry | null
    if (!tried || tried.programId !== programId || tried.date !== today) return null
    if (!within(tried.seconds, 1, MAX_SECONDS) || !within(tried.drills, 1, MAX_DRILLS)) return null
    return { programId, date: today, seconds: tried.seconds, drills: tried.drills }
  } catch { return null }
}
