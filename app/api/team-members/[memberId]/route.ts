import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { apiError } from '@/lib/api-error'
import { teamGateCode } from '@/lib/team-join'

export async function PATCH(request: Request, props: { params: Promise<{ memberId: string }> }) {
  const params = await props.params
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 })
  const body = await request.json().catch(() => null) as { status?: string } | null
  if (!['accepted', 'declined'].includes(body?.status ?? '')) return NextResponse.json({ error: 'สถานะไม่ถูกต้อง' }, { status: 400 })
  const { error } = await supabase.rpc('respond_team_invite', { p_member_id: params.memberId, p_status: body?.status })
  const gate = teamGateCode(error?.message)
  if (gate) return apiError(gate, 409)
  if (error) return NextResponse.json({ error: 'อัปเดตคำเชิญไม่สำเร็จ' }, { status: 400 })
  return NextResponse.json({ ok: true })
}
