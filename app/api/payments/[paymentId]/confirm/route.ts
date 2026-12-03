import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { apiError } from '@/lib/api-error'

type PaymentQueryResult = {
  id: string
  team_id: string
  tournament_id: string
  status: string
  tournaments: { organizer_id: string } | { organizer_id: string }[] | null
}

function firstRelation<T>(relation: T | T[] | null): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation
}

export async function POST(_request: Request, props: { params: Promise<{ paymentId: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'organizer' && profile?.role !== 'admin') {
    return NextResponse.json({ error: 'ไม่มีสิทธิ์ยืนยันการชำระเงิน' }, { status: 403 })
  }

  const { data: payment, error: paymentError } = await supabase
    .from('payments')
    .select('id, team_id, tournament_id, status, tournaments(organizer_id)')
    .eq('id', params.paymentId)
    .single()

  if (paymentError || !payment) {
    return NextResponse.json({ error: 'ไม่พบรายการชำระเงิน' }, { status: 404 })
  }

  const typedPayment = payment as PaymentQueryResult
  const tournament = firstRelation(typedPayment.tournaments)
  const isAdmin = profile?.role === 'admin'

  if (tournament?.organizer_id !== user.id) {
    // An admin decides another organizer's slip on /admin/tournaments, with a reason and an audit
    // entry (sql/118, owner 3 Dec 2026), not here.
    if (isAdmin) return apiError('slipUseAdminPage', 403)
    return NextResponse.json({ error: 'ไม่มีสิทธิ์ยืนยันรายการนี้' }, { status: 403 })
  }

  const { error: confirmError } = await supabase.rpc('confirm_payment_safely', {
    p_payment_id: params.paymentId,
  })

  if (confirmError) {
    // sql/102: confirm_payment_safely confirms only a team that is waiting (or already confirmed).
    if (confirmError.message.includes('TEAM_NOT_PENDING')) return apiError('teamStatusLocked', 409)
    // sql/103: a payment is confirmed only with a slip.
    if (confirmError.message.includes('SLIP_REQUIRED')) return apiError('paymentSlipRequired', 409)
    // sql/105: a rejected slip is final; the coach sends a new one.
    if (confirmError.message.includes('PAYMENT_REJECTED')) return apiError('paymentRejected', 409)
    // payments_one_open_payment_per_team_idx (sql/105): an admin confirming a rejected slip while the
    // team already has an open one.
    if (confirmError.code === '23505') return apiError('paymentExists', 409)
    return NextResponse.json({ error: 'ยืนยันการชำระเงินไม่สำเร็จ กรุณาลองใหม่หรือติดต่อผู้ดูแลระบบ' }, { status: 400 })
  }

  return NextResponse.json({ ok: true })
}
