'use client'

import { use, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { NextIntlClientProvider } from 'next-intl'
import type { Locale } from '@/i18n/config'
import { loadWithRetry } from '@/lib/load-with-retry'
import type th from '@/messages/th.json'

// The words the client components use, as one script a language that the browser keeps, instead of a
// copy of the whole app's text inside every page (about 50 KB each time; ADR-009). The two files hold
// the same keys (tests/i18n.test.ts), so no fallback has to be merged here.
const text = {
  th: () => import('@/messages/th.json'),
  en: () => import('@/messages/en.json'),
}
const loading: Partial<Record<Locale, Promise<typeof th>>> = {}
function messagesOf(locale: Locale): Promise<typeof th> {
  // The page the server sent stays on screen while this waits or tries again. A final failure is
  // forgotten, so "try again" on the error page really does.
  return loading[locale] ??= loadWithRetry(text[locale]).then(
    file => file.default as typeof th,
    error => { delete loading[locale]; throw error },
  )
}

// Shows nothing: next/dynamic names its script in the page's <head>, so the text comes down with the
// other scripts and not after them. The import must be written here, inside dynamic(), for the
// compiler to see it. A failure is left to messagesOf.
const Nothing = () => null
const Preload = {
  th: dynamic(() => import('@/messages/th.json').then(() => Nothing, () => Nothing)),
  en: dynamic(() => import('@/messages/en.json').then(() => Nothing, () => Nothing)),
}

/** One provider for both languages, so switching keeps what the person was doing on the page. */
export default function ClientText({ locale, children }: { locale: Locale; children: ReactNode }) {
  const Script = Preload[locale]
  return <NextIntlClientProvider locale={locale} messages={use(messagesOf(locale))} timeZone="Asia/Bangkok">
    <Script />
    {children}
  </NextIntlClientProvider>
}
