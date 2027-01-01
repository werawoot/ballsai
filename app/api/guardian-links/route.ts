import { NextResponse } from 'next/server'
import { apiError } from '@/lib/api-error'
import { checkAddressRateLimit, checkUserRateLimit } from '@/lib/rate-limit'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// Per account, behind a ceiling per address of ADDRESS_CEILING_MULTIPLIER times this (lib/rate-limit.ts, T65).
const RATE_LIMIT = { scope: 'guardian-request', limit: 10, windowSeconds: 5 * 60 }

export async function POST(request: Request) {
  const rateLimit = await checkAddressRateLimit(request, RATE_LIMIT)
  if (!rateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(rateLimit.retryAfterSeconds) })
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  const userRateLimit = await checkUserRateLimit(user.id, RATE_LIMIT)
  if (!userRateLimit.allowed) return apiError('tooManyRequests', 429, { retryAfter: String(userRateLimit.retryAfterSeconds) })

  const body = await request.json().catch(() => null) as { athleteEmail?: string; consent?: boolean } | null
  const athleteEmail = body?.athleteEmail?.trim()
  if (!athleteEmail || !athleteEmail.includes('@')) return NextResponse.json({ error: 'กรุณากรอกอีเมลบัญชีนักกีฬาที่ถูกต้อง' }, { status: 400 })

  const { data, error } = await supabase.rpc('request_guardian_link', {
    p_athlete_email: athleteEmail,
    p_confirm_consent: body?.consent === true,
  })
  if (!error) return NextResponse.json({ ok: true, linkId: data })

  // Asked for somebody already linked: the link stays as it is (sql/136).
  if (error.message.includes('GUARDIAN_ALREADY_LINKED')) return apiError('guardianAlreadyLinked', 409)
  if (error.message.includes('GUARDIAN_ROLE_REQUIRED')) return NextResponse.json({ error: 'บัญชีนี้ต้องเลือกบทบาทผู้ปกครองใน onboarding ก่อน' }, { status: 403 })
  if (error.message.includes('ATHLETE_NOT_FOUND')) return NextResponse.json({ error: 'ไม่พบบัญชีนักกีฬาตามอีเมลนี้' }, { status: 404 })
  if (error.message.includes('ATHLETE_PROFILE_REQUIRED')) return NextResponse.json({ error: 'นักกีฬาต้องทำ onboarding ก่อนจึงเชื่อมบัญชีได้' }, { status: 400 })
  if (error.message.includes('CONSENT_REQUIRED')) return NextResponse.json({ error: 'กรุณายืนยันความยินยอมก่อนส่งคำขอ' }, { status: 400 })
  return NextResponse.json({ error: 'ส่งคำขอเชื่อมบัญชีไม่สำเร็จ' }, { status: 400 })
}
