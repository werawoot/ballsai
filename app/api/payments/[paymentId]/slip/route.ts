import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { apiError } from '@/lib/api-error'
import { thaiDate } from '@/lib/athlete-private'
import { logServerError } from '@/lib/monitoring'
import { bangkokToday } from '@/lib/public-tournaments'

type SlipTournament = { organizer_id: string; start_date: string | null; end_date: string | null }
type PaymentSlip = {
  id: string
  user_id: string
  slip_url: string | null
  created_at: string
  tournaments: SlipTournament | SlipTournament[] | null
}

// The nightly deletion (sql/139) takes a slip one year after the competition ends, and never sooner than a year after it was sent.
function pastItsYear(payment: PaymentSlip, tournament: SlipTournament | null) {
  const sent = thaiDate(new Date(payment.created_at))
  const ended = tournament?.end_date ?? tournament?.start_date ?? sent
  const from = ended > sent ? ended : sent
  const today = bangkokToday()
  return from <= `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
}

function firstRelation<T>(relation: T | T[] | null): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation
}

export async function GET(_request: Request, props: { params: Promise<{ paymentId: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })

  const [{ data: profile }, { data: payment, error: paymentError }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).single(),
    supabase
      .from('payments')
      .select('id, user_id, slip_url, created_at, tournaments(organizer_id, start_date, end_date)')
      .eq('id', params.paymentId)
      .single(),
  ])

  if (paymentError || !payment) return NextResponse.json({ error: 'ไม่พบสลิปการชำระเงิน' }, { status: 404 })

  const typedPayment = payment as PaymentSlip
  const tournament = firstRelation(typedPayment.tournaments)
  const canRead = typedPayment.user_id === user.id || profile?.role === 'admin' || tournament?.organizer_id === user.id
  if (!canRead || !typedPayment.slip_url) return NextResponse.json({ error: 'ไม่มีสิทธิ์ดูสลิปนี้' }, { status: 403 })

  // Payment evidence must never be relayed through a legacy public URL. New uploads
  // store an object path only and receive a short-lived signed URL. SQL37 removes
  // historic URL values after the owner has approved their disposal.
  if (/^https?:\/\//.test(typedPayment.slip_url)) {
    return NextResponse.json(
      { error: 'สลิปเก่ารายการนี้ถูกกักไว้เพื่อความปลอดภัย กรุณาติดต่อผู้จัดรายการ' },
      { status: 410 },
    )
  }

  const { data: signedUrl, error: signedUrlError } = await supabase.storage
    .from('slips')
    .createSignedUrl(typedPayment.slip_url, 60)

  if (signedUrlError || !signedUrl?.signedUrl) {
    const missing = (signedUrlError as { statusCode?: string } | null)?.statusCode === '404' || signedUrlError?.message === 'Object not found'
    if (missing && pastItsYear(typedPayment, tournament)) return apiError('slipDeleted', 410)
    logServerError({ event: 'payment_slip_open_failed', userId: user.id, route: '/api/payments/[paymentId]/slip', metadata: { paymentId: typedPayment.id, missing }, error: signedUrlError })
    return NextResponse.json({ error: 'ไม่สามารถเปิดสลิปได้ในขณะนี้' }, { status: 500 })
  }

  return NextResponse.redirect(signedUrl.signedUrl)
}
