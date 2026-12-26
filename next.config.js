import { fileURLToPath } from 'node:url'
import createNextIntlPlugin from 'next-intl/plugin'

// Points next-intl at i18n/request.ts, which picks the language for each request.
const withNextIntl = createNextIntlPlugin('./i18n/request.ts')

// Sent with every response (T73, owner 26 Dec 2026; docs/security-checks.md). No other site may show our
// pages inside its own (frame-ancestors, and X-Frame-Options for a browser that does not know it); a file is
// only ever the type we say it is; and a site opened from here learns our address, never whose page it was.
const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
]

// Keep the local dev compiler separate from production builds. Running `next build`
// while `next dev` is open otherwise replaces dev CSS artifacts under the shared
// `.next` directory and can leave localhost temporarily unstyled.
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
  // A page that arrives in pieces is not drawn twice. Goes with the update to Next 16.2 or later.
  webpack: (config, { isServer }) => {
    if (!isServer) config.module.rules.push({
      test: /next[\\/]dist[\\/]compiled[\\/]react-dom[\\/]cjs[\\/]react-dom-client\.production\.js$/,
      loader: fileURLToPath(new URL('./scripts/patch-react-hydration.cjs', import.meta.url)),
    })
    return config
  },
}

export default withNextIntl(nextConfig)
