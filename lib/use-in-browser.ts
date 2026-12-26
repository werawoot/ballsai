import { useSyncExternalStore } from 'react'

const nothingChanges = () => () => {}

/** Something only the browser can answer, and that stays the same while the page is open. False on the server
 * and in the first render, so both draw the same page. */
export const useInBrowser = (answer: () => boolean) => useSyncExternalStore(nothingChanges, answer, () => false)
