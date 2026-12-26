'use client'

import { listenForInstall } from '@/lib/install-app'

// In the root layout. Listens as soon as its script runs, not in an effect: the browser may offer its prompt
// before React has the page.
if (typeof window !== 'undefined') listenForInstall(window)

export default function KeepInstallPrompt() {
  return null
}
