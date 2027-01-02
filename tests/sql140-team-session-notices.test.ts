import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'

// A coach makes or cancels a session, and the team is told (sql/140). Who, once and in which words is tried on
// Postgres (sql/checks/140-sandbox-test.mjs); here is what ties the file to the app.
const code = readFileSync('sql/140-team-session-notices-v1.sql', 'utf8').replace(/--[^\n]*/g, '')

describe('sql/140', () => {
  it('writes the day as the sessions on the page do', () => {
    const days = code.match(/array\[('[^\]]*')\]\)\[/)![1].split(',').map(day => day.trim().slice(1, -1))
    expect(days).toEqual(Object.values(th.teamEvents.weekdays))
    expect(code).toContain("'FMDD/FMMM · HH24:MI'")
    expect(th.teamEvents.when).toBe('{weekday} {day}/{month} · {time} น.')
  })

  it('opens where the session is answered, for the athlete and for the guardian', () => {
    expect([...new Set(code.match(/'\/[a-z-]+#[a-z-]+'/g))].sort()).toEqual(["'/guardian#me-events'", "'/team-members#me-events'"])
    expect(readFileSync('app/team-members/MyEventsPanel.tsx', 'utf8')).toContain('id="me-events"')
    for (const page of ['team-members', 'guardian']) expect(readFileSync(`app/${page}/page.tsx`, 'utf8')).toContain('<MyEventsPanel')
  })

  it('gives the app nothing to call', () => {
    expect(code).not.toMatch(/^\s*grant /m)
    expect(code).toMatch(/revoke all on function public\.notify_team_session\(\) from public, anon, authenticated/)
  })
})
