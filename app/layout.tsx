import { Suspense } from 'react'
import type { Metadata, Viewport } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import '@fontsource/sarabun/300.css'
import '@fontsource/sarabun/400.css'
import '@fontsource/sarabun/600.css'
import '@fontsource/sarabun/700.css'
import '@fontsource/sarabun/800.css'
import '@fontsource/oswald/400.css'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/600.css'
import '@fontsource/oswald/700.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/barlow-condensed/900.css'
import '@fontsource/ibm-plex-sans-thai/400.css'
import '@fontsource/ibm-plex-sans-thai/500.css'
import '@fontsource/ibm-plex-sans-thai/600.css'
import '@fontsource/ibm-plex-sans-thai/700.css'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import ClientText from '@/components/ClientText'
import KeepInstallPrompt from '@/components/KeepInstallPrompt'
import SiteNav from '@/components/SiteNav'
import TapMark from '@/components/TapMark'
import { siteUrl } from '@/lib/seo'
import './globals.css'
import './ui.css'
// Its rules apply only where a .gl element is on the page (ADR-014), including the body:has(.gl)
// ones. Loaded here for every route, as the root route skeleton did until it was removed (owner,
// 15 Nov 2026; docs/e2e.md).
import './glass.css'

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('meta'), getLocale()])
  return {
    title: t('title'),
    description: t('description'),
    // What a link shows when it is shared (owner, 25 Dec 2026: LINE first). Next.js fills in each page's own
    // title and description and the picture in app/opengraph-image.jpg (scripts/make-share-image.mjs).
    metadataBase: new URL(siteUrl()),
    openGraph: { type: 'website', siteName: 'DOENSAI.com', locale: locale === 'en' ? 'en_US' : 'th_TH' },
    twitter: { card: 'summary_large_image' },
    // The name under the icon on an iPhone's home screen, whatever page it was added from (app/manifest.ts).
    appleWebApp: { title: 'DOENSAI' },
  }
}

// `viewport-fit=cover` is what makes `env(safe-area-inset-bottom)` report the iPhone home
// indicator's height instead of 0, so the bottom bar can sit above it rather than under it.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The language the person chose (i18n/request.ts). ClientText gives client components the same
  // locale and the same message files, so a client string can never disagree with the page.
  const locale = await getLocale()
  // data-scroll-behavior: where a page scrolls smoothly (team-hub.css), going to another page still jumps to its top.
  return (
    <html lang={locale} data-scroll-behavior="smooth">
      <body>
        <ClientText locale={locale}>
          {children}
          <SiteNav />
        </ClientText>
        <Suspense fallback={null}><TapMark /></Suspense>
        <KeepInstallPrompt />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
