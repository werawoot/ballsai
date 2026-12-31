'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { History, Loader2, Undo2 } from 'lucide-react'

type MatchResultRow = {
  id: string
  tournament_id: string
  team_a_id: string
  team_b_id: string
  team_a_score: number
  team_b_score: number
  status: string
  created_at: string
}

export default function MatchResultHistory({
  matchResults,
  teamNames,
  tournamentNames,
}: {
  matchResults: MatchResultRow[]
  teamNames: Record<string, string>
  tournamentNames: Record<string, string>
}) {
  const router = useRouter()
  const [voidingId, setVoidingId] = useState('')
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const voidResult = async (result: MatchResultRow) => {
    const teamA = teamNames[result.team_a_id] ?? 'Team A'
    const teamB = teamNames[result.team_b_id] ?? 'Team B'
    const confirmed = window.confirm(
      `ยกเลิกผล ${teamA} ${result.team_a_score} - ${result.team_b_score} ${teamB}?\n\n` +
      'Power Rating, XP และ Badge ที่ได้จากนัดนี้จะถูกคืนค่ากลับ และผลนัดนี้จะถูกทำเครื่องหมายว่ายกเลิก'
    )
    if (!confirmed) return

    setVoidingId(result.id)
    setMessage(null)
    const response = await fetch(`/api/match-results/${result.id}/void`, { method: 'POST' })
    const payload = await response.json().catch(() => null) as { error?: string; revertedPerformances?: number } | null
    setVoidingId('')

    if (!response.ok) {
      setMessage({ kind: 'error', text: payload?.error ?? 'ยกเลิกผลแข่งไม่สำเร็จ' })
      return
    }

    const reverted = payload?.revertedPerformances ?? 0
    setMessage({ kind: 'success', text: reverted > 0 ? `ยกเลิกผลแข่งแล้ว · คืนค่านักกีฬา ${reverted} คน` : 'ยกเลิกผลแข่งแล้ว' })
    router.refresh()
  }

  const title = <h2 className="gp-title"><History size={18} aria-hidden="true" /> ผลที่บันทึกไปแล้ว</h2>
  if (matchResults.length === 0) {
    return <section className="gp-card">{title}<p className="gp-muted">ยังไม่มีผลแข่งที่บันทึกในรายการของคุณ</p></section>
  }

  return (
    <section className="gp-card">
      {title}
      {message && <p role={message.kind === 'success' ? 'status' : 'alert'} className={message.kind === 'success' ? 'gp-ok' : 'gp-alert'}>{message.text}</p>}
      <ul className="mr-history">
        {matchResults.map(result => {
          const isVoid = result.status === 'void'
          return (
            <li key={result.id} className={isVoid ? 'is-void' : undefined}>
              <div>
                <b>{teamNames[result.team_a_id] ?? 'Team A'} {result.team_a_score} - {result.team_b_score} {teamNames[result.team_b_id] ?? 'Team B'}</b>
                <small>{tournamentNames[result.tournament_id] ?? 'รายการแข่งขัน'} · {new Date(result.created_at).toLocaleDateString('th-TH')}</small>
              </div>
              {isVoid ? <span className="gl-status is-muted">ยกเลิกแล้ว</span> : (
                <button type="button" onClick={() => voidResult(result)} disabled={Boolean(voidingId)} className="ui-btn ui-btn-ghost ui-btn-sm is-danger">
                  {voidingId === result.id ? <Loader2 size={16} aria-hidden="true" /> : <Undo2 size={16} aria-hidden="true" />}
                  {voidingId === result.id ? 'กำลังยกเลิก...' : 'ยกเลิกผล'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="gp-muted">
        ยกเลิกได้เฉพาะผลที่ยังเป็นนัดล่าสุดของนักกีฬาทุกคนในนัดนั้น ถ้ามีนัดใหม่กว่าบันทึกทับไปแล้ว ต้องยกเลิกนัดล่าสุดก่อน
      </p>
    </section>
  )
}
