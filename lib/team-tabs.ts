// The five parts of a coach's team page (/team-members/[teamId]), each one tap away (T85).

export const TEAM_TABS = ['events', 'squad', 'plan', 'notes', 'manage'] as const
export type TeamTab = (typeof TEAM_TABS)[number]

export const isTeamTab = (value: unknown): value is TeamTab => TEAM_TABS.some(tab => tab === value)

// Where the page opens when the address names no part: the players while somebody waits for an
// answer or nobody has joined yet (inviting is the head coach's next step, not an assistant's), the
// sessions on every other day.
export const firstTeamTab = ({ members, requests, canInvite }: { members: number; requests: number; canInvite: boolean }): TeamTab =>
  requests > 0 || (members === 0 && canInvite) ? 'squad' : 'events'

/** The join link's card on a team's page (sql/83). */
export const teamInviteHref = (teamId: string) => `/team-members/${encodeURIComponent(teamId)}?tab=squad#tp-join`
