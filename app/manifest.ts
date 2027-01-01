import type { MetadataRoute } from 'next'
import { LANDING_PATH } from '@/lib/safe-next'
import th from '@/messages/th.json'

// What a phone needs to keep DOENSAI on its home screen (owner, 26 Dec 2026; T71). It opens where signing in does:
// /welcome sends each role to its first page (landingFor in lib/onboarding.ts), and to sign in first when signed
// out. An icon kept from before opens /profile, which still works. One file for everyone, asked for without
// cookies, so it is in Thai. The icons come from scripts/make-app-icons.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'DOENSAI',
    short_name: 'DOENSAI',
    description: th.meta.description,
    lang: 'th',
    start_url: LANDING_PATH,
    scope: '/',
    display: 'standalone',
    background_color: '#DDEFE0',
    theme_color: '#0B1220',
    icons: [
      { src: '/brand/app-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/app-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/brand/app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
