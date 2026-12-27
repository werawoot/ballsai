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

// NEXT_DIST_DIR keeps the browser flows' build (.next-e2e) and the dev server (.next-dev) out of `.next`: a build
// into a folder that a running server still reads from would take its files away.
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // AGENTS.md is the owner's: without these two, Next 16 adds its own text for AI agents to it when the dev server starts.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
}

export default withNextIntl(nextConfig)
