import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// A list whose last row is answered goes empty when the page is read again. What the person was told ("accepted",
// "deleted") must stay (docs/e2e.md, 27 Dec 2026), so no list with an answer of its own may vanish on "no rows" alone.
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(join(dir, item.name)) : item.name.endsWith('.tsx') ? [join(dir, item.name)] : [])

// Their lists do not shrink by an answer: three show the team's members, and an event stays listed once answered.
const NEVER_SHRINK = ['MyEventsPanel.tsx', 'CoachNotesPanel.tsx', 'CoachSkillPanel.tsx', 'MatchMinutesPanel.tsx'].map(name => name === 'CoachNotesPanel.tsx' ? join('[teamId]', name) : name)

describe('an answer outlives the last row of its list', () => {
  const lists = [...files('app'), ...files('components')].filter(path => { const code = readFileSync(path, 'utf8'); return /^'use client'/.test(code) && /router\.refresh\(\)/.test(code) && /\[(message|feedback), set/.test(code) && !NEVER_SHRINK.some(name => path.endsWith(name)) })
  it('covers the five that lost it', () => {
    for (const name of ['StaffInvitesPanel', 'MyEntriesPanel', 'AthleteSkillInbox', 'AthleteAttestationInbox', 'MyCoachNotesPanel']) expect(lists.some(path => path.endsWith(`${name}.tsx`)), name).toBe(true)
  })
  it.each(lists)('%s', path => {
    expect(readFileSync(path, 'utf8')).not.toMatch(/if \((!\w+\.length|\w+\.length === 0)\) return null/)
  })
})
