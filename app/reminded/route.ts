import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// Where a tap on the training reminder lands (public/push-sw.js): the training it was about. The push says nothing and a
// phone may serve an athlete, a parent of two, or both, so the database is asked whose training is still to do today:
// one's own first (/today), then a child's page.
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url), 303)
  const db = await createServerSupabaseClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return to('/login?next=/reminded')
  const { data: athlete } = await db.rpc('my_reminded_athlete')
  return to(typeof athlete === 'string' && athlete !== user.id ? `/guardian/${encodeURIComponent(athlete)}/progress` : '/today')
}
