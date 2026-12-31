import type { ReactNode } from 'react'

const SHOWN = 3

// The first three cards of a list, and the rest closed until they are asked for.
export default function ShortList({ items, more }: { items: ReactNode[]; more: (count: number) => string }) {
  const rest = items.slice(SHOWN)
  return <>
    {items.slice(0, SHOWN)}
    {rest.length > 0 && <details className="tp-rest"><summary>{more(rest.length)}</summary><div className="te">{rest}</div></details>}
  </>
}
