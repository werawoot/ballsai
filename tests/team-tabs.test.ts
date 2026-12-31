import { describe, expect, it } from 'vitest'
import { TEAM_TABS, firstTeamTab, isTeamTab, teamInviteHref } from '@/lib/team-tabs'
import en from '@/messages/en.json'
import th from '@/messages/th.json'

// The parts of a coach's team page (T85, owner: "เริ่มทำหน้าทีมของโค้ช", 31 Dec 2026).
describe('the parts of the team page', () => {
  it('opens on the players while somebody waits or nobody has joined, else on the sessions', () => {
    expect(firstTeamTab({ members: 0, requests: 0, canInvite: true })).toBe('squad')
    expect(firstTeamTab({ members: 12, requests: 1, canInvite: true })).toBe('squad')
    expect(firstTeamTab({ members: 12, requests: 0, canInvite: true })).toBe('events')
    // An assistant coach cannot invite.
    expect(firstTeamTab({ members: 0, requests: 0, canInvite: false })).toBe('events')
  })

  it('takes only its own names from an address', () => {
    expect(TEAM_TABS.every(isTeamTab)).toBe(true)
    for (const value of [null, undefined, '', 'Events', 'constructor']) expect(isTeamTab(value)).toBe(false)
  })

  it('has a word for every part in both languages', () => {
    for (const messages of [th, en]) expect(Object.keys(messages.teamPage.tabs).sort()).toEqual([...TEAM_TABS].sort())
  })

  it('leads to the join link on the part that holds it', () => {
    expect(teamInviteHref('a/b')).toBe('/team-members/a%2Fb?tab=squad#tp-join')
  })
})
