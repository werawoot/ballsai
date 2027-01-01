// Every row of a list, a page of 1,000 at a time, so a long list is never cut off at the API limit. The caller orders by
// a unique key last, so that no row is skipped or repeated between pages. If a page fails, `rows` is short and `error` says so.
const PAGE = 1000

export type Page<Row> = { data: Row[] | null; error: { code?: string } | null }

export async function readAll<Row>(page: (from: number, to: number) => PromiseLike<Page<Row>>): Promise<{ rows: Row[]; error: { code?: string } | null }> {
  const rows: Row[] = []
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await page(start, start + PAGE - 1)
    if (error) return { rows, error }
    const got = data ?? []
    rows.push(...got)
    if (got.length < PAGE) return { rows, error: null }
  }
}
