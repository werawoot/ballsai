import { revalidateTag } from 'next/cache'

// The shared copies of every public page that shows an athlete (lib/public-data.ts). They are
// kept for a minute and the first reader after that still gets the old one, so whatever takes
// an athlete out of public view drops them here at once.
export function refreshPublicAthletePages() {
  revalidateTag('public-ranking', { expire: 0 })
  revalidateTag('public-athletes', { expire: 0 })
  revalidateTag('public-player', { expire: 0 })
}
