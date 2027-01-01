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

  const body = await request.json().catch(() => null) as { athleteEmail?: string; consent?: boolean; version?: unknown; health?: unknown; public?: unknown } | null
  const athleteEmail = body?.athleteEmail?.trim()
  if (!athleteEmail || !athleteEmail.includes('@')) return NextResponse.json({ error: 'กรุณากรอกอีเมลบัญชีนักกีฬาที่ถูกต้อง' }, { status: 400 })

  if (body?.consent !== true) return NextResponse.json({ error: 'กรุณายืนยันความยินยอมก่อนส่งคำขอ' }, { status: 400 })

  // With a version of the words (sql/138): the boxes that were ticked go with the request.
  const { data, error } = typeof body.version === 'string'
    ? await supabase.rpc('request_guardian_link_with_consents', { p_athlete_email: athleteEmail, p_version: body.version, p_health: body.health === true, p_public: body.public === true })
    : await supabase.rpc('request_guardian_link', { p_athlete_email: athleteEmail, p_confirm_consent: true })
  if (!error) return NextResponse.json({ ok: true, linkId: data })

  // The words changed while the page was open, or a page from before the boxes: the request without them is closed then.
  const closed = typeof body.version !== 'string' && error.code === '42501' && error.message.includes('permission denied for function')
  if (closed) console.warn(JSON.stringify({ level: 'warn', event: 'guardian_request_without_boxes' }))
  if (closed || error.message.includes('CONSENT_TEXT_CHANGED')) return apiError('consentTextChanged', 409)

  // Asked for somebody already linked: the link stays as it is (sql/136).
  if (error.message.includes('GUARDIAN_ALREADY_LINKED')) return apiError('guardianAlreadyLinked', 409)
  if (error.message.includes('GUARDIAN_ROLE_REQUIRED')) return NextResponse.json({ error: 'บัญชีนี้ต้องเลือกบทบาทผู้ปกครองใน onboarding ก่อน' }, { status: 403 })
  if (error.message.includes('ATHLETE_NOT_FOUND')) return NextResponse.json({ error: 'ไม่พบบัญชีนักกีฬาตามอีเมลนี้' }, { status: 404 })
  if (error.message.includes('ATHLETE_PROFILE_REQUIRED')) return NextResponse.json({ error: 'นักกีฬาต้องทำ onboarding ก่อนจึงเชื่อมบัญชีได้' }, { status: 400 })
  return NextResponse.json({ error: 'ส่งคำขอเชื่อมบัญชีไม่สำเร็จ' }, { status: 400 })
}
