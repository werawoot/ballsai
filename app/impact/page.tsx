import { permanentRedirect } from 'next/navigation'

// "Our story" became /about on 28 Dec 2026. The old address is on other sites and in search results.
export default function ImpactAlias() {
  permanentRedirect('/about')
}
