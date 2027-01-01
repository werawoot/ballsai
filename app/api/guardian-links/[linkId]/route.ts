import { NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { refreshPublicAthletePages } from '@/lib/public-cache'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'guardian-unlink', limit: 20, windowSeconds: 5 * 60 }

export async function PATCH(request: Request, props: { params: Promise<{ linkId: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  const body = await request.json().catch(() => null) as { status?: string } | null
  if (!['accepted', 'declined'].includes(body?.status ?? '')) return NextResponse.json({ error: 'สถานะไม่ถูกต้อง' }, { status: 400 })
  const { error } = await supabase.rpc('respond_guardian_link', { p_link_id: params.linkId, p_status: body?.status })
  if (error) return NextResponse.json({ error: 'อัปเดตคำขอไม่สำเร็จ' }, { status: 400 })
  return NextResponse.json({ ok: true })
}

// `?waiting=1`: the guardian is taking back a request they see as waiting. If the child has accepted it since, nothing
// ends: ending a link also closes the child's profile, and the page asks that in other words.
export async function DELETE(request: Request, props: { params: Promise<{ linkId: string }> }) {
  const params = await props.params
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })
  const waiting = new URL(request.url).searchParams.get('waiting') === '1'
  if (waiting) {
    const { data: link, error } = await supabase.from('guardian_links').select('status').eq('id', params.linkId).eq('guardian_id', user.id).maybeSingle()
    if (error || !link) return apiError('guardianCancelFailed', 400)
    if (link.status === 'accepted') return apiError('guardianRequestAccepted', 409)
  }
  const { error } = await supabase.rpc('revoke_guardian_link', { p_link_id: params.linkId })
  if (error) return waiting ? apiError('guardianCancelFailed', 400) : NextResponse.json({ error: 'ยกเลิกการเชื่อมบัญชีไม่สำเร็จ' }, { status: 400 })
  if (waiting) return NextResponse.json({ ok: true })
  // Without the consent the profile is no longer public (sql/136).
  refreshPublicAthletePages()
  return NextResponse.json({ ok: true })
}
