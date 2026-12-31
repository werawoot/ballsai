import type { ReactNode } from 'react'
import { glassSceneStyle } from '@/lib/stock-photos'
import '@/app/glass.css'
import '@/app/glass-page.css'

// A working page on the light glass design (ADR-014): the shared top bar over a green head with
// the page's title, then its cards over the blurred grass. No head photo, as in the admin area:
// these pages are opened to get something done, and a phone at the pitch has less to load.
// `wide` widens the column; `top` goes above the head (a venue's own photos).
export default function GlassPage({ header, top, kicker, title, lead, extra, wide, className = '', children }: {
  header: ReactNode
  top?: ReactNode
  kicker?: ReactNode
  title?: ReactNode
  lead?: ReactNode
  extra?: ReactNode
  wide?: boolean
  className?: string
  children: ReactNode
}) {
  return <main className={`bds-page gl gl-scene is-quiet gp${wide ? ' is-wide' : ''}${className ? ` ${className}` : ''}`} style={glassSceneStyle(null)}>
    {header}
    {top}
    {title && <section className="gp-head gl-on-photo"><div>
      {kicker && <p className="gp-kicker">{kicker}</p>}
      <h1>{title}</h1>
      {lead && <p className="gp-lead">{lead}</p>}
      {extra}
    </div></section>}
    <div className="gp-wrap">{children}</div>
  </main>
}
