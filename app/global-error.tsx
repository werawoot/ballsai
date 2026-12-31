'use client'

import { useEffect } from 'react'
import text from '@/messages/global-error.json'
import { reportClientError } from '@/lib/report-client-error'

// Shown only when the root layout itself fails, so no translation provider or site style
// is available: the Thai text comes from its own small file, because this
// script is on every page and messages/th.json is the whole app's text.
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError(error) }, [error])
  return (
    <html lang="th">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'linear-gradient(180deg, #0E3A22, #14532D)', color: '#fff', fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center' }}>
        <main>
          <p style={{ color: '#A7F3C5', fontSize: 13, fontWeight: 700 }}>DOENSAI.COM</p>
          <h1 style={{ fontSize: 32, margin: '8px 0' }}>{text.errorTop} {text.errorBottom}</h1>
          <p style={{ color: 'rgba(255,255,255,.88)', maxWidth: 420 }}>{text.errorBody}</p>
          <button type="button" onClick={reset} style={{ marginTop: 16, background: '#16E06E', color: '#0B1220', border: 0, borderRadius: 999, minHeight: 48, padding: '0 24px', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>{text.retry}</button>
        </main>
      </body>
    </html>
  )
}
