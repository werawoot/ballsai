/**
 * Runs `load`, and after a failure waits and tries again: a phone on a weak network often gets a
 * script on the second try. Gives up with the last error once the waits are used.
 */
export async function loadWithRetry<T>(load: () => Promise<T>, waitsMs: readonly number[] = [1000, 3000, 8000]): Promise<T> {
  for (const wait of waitsMs) {
    try { return await load() } catch { await new Promise(resolve => setTimeout(resolve, wait)) }
  }
  return load()
}
