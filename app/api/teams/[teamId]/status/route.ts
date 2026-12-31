import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { sendTeamStatusEmail } from '@/lib/email'
import { logServerError } from '@/lib/monitoring'
import { apiError } from '@/lib/api-error'

type TeamStatusBody = {
  status?: 'confirmed' | 'rejected'
}

type TeamQueryResult = {
  id: string
  name: string
  created_by: string | null // null: added by the organizer (sql/133), so there is nobody to email
  tournaments: { name: string; organizer_id: string } | { name: string; organizer_id: string }[] | null
  profiles: { email: string | null } | { email: string | null }[] | null
}

function firstRelation<T>(relation: T | T[] | null): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation
}

export async function POST(request: Request, props: { params: Promise<{ teamId: string }> }) {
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
    return NextResponse.json({ error: 'ไม่มีสิทธิ์ยืนยันทีม' }, { status: 403 })
  }

  const body = (await request.json()) as TeamStatusBody
  if (body.status !== 'confirmed' && body.status !== 'rejected') {
    return NextResponse.json({ error: 'สถานะไม่ถูกต้อง' }, { status: 400 })
  }

  const { data: team, error: teamError } = await supabase
    .from('teams')
    .select('id, name, created_by, tournaments(name, organizer_id), profiles:created_by(email)')
    .eq('id', params.teamId)
    .single()

  if (teamError || !team) {
    return NextResponse.json({ error: 'ไม่พบทีมที่ต้องการอัปเดต' }, { status: 404 })
  }

  const typedTeam = team as TeamQueryResult
  const tournament = firstRelation(typedTeam.tournaments)
  const teamOwner = firstRelation(typedTeam.profiles)
  const isAdmin = profile?.role === 'admin'
  const organizerId = tournament?.organizer_id

  if (!isAdmin && organizerId !== user.id) {
    return NextResponse.json({ error: 'ไม่มีสิทธิ์จัดการทีมนี้' }, { status: 403 })
  }

  const { error: updateError } = await supabase
    .from('teams')
    .update({ status: body.status })
    .eq('id', params.teamId)

  if (updateError) {
    // The status rules of sql/102 (team_status_transition_guard): a paid team waits for its
    // confirmed payment; a confirmed or rejected team does not change again.
    if (updateError.message.includes('TEAM_PAYMENT_REQUIRED')) return apiError('teamPaymentRequired', 409)
    if (updateError.message.includes('TEAM_STATUS_TRANSITION')) return apiError('teamStatusLocked', 409)
    logServerError({ event: 'team_status_update_failed', userId: user.id, route: '/api/teams/[teamId]/status', metadata: { teamId: params.teamId, code: updateError.code ?? null }, error: updateError })
    return NextResponse.json({ error: 'อัปเดตสถานะทีมไม่สำเร็จ' }, { status: 400 })
  }

  const email = teamOwner?.email
  if (email) {
    const emailResult = await sendTeamStatusEmail({
      teamName: typedTeam.name,
      tournamentName: tournament?.name ?? 'รายการแข่งขัน',
      email,
      status: body.status,
    })
    if (!emailResult.sent) {
      logServerError({
        event: 'team_status_email_failed',
        userId: user.id,
        route: '/api/teams/[teamId]/status',
        metadata: { teamId: params.teamId, reason: emailResult.reason },
      })
    }
  }

  return NextResponse.json({ ok: true })
}
