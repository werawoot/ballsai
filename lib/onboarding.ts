// What /welcome asks and saves (UX report 8, mockups 1-2): two screens, who you are and which
// sport. Who you are decides where you go, so the old "what do you want to start with" screen
// is gone, but the answers saved to `profiles` are the ones the database already accepts
// (profiles_onboarding_persona_check and profiles_onboarding_goal_check, sql/27): no SQL change.

import { appModeLanding, effectiveAppMode, type AppMode } from '@/lib/app-mode'
import { homeKind } from '@/lib/role-home'

/** What the person taps. Coach and organizer are two choices so each reads as itself. */
export type Choice = 'athlete' | 'guardian' | 'coach' | 'organizer' | 'venue_owner' | 'sponsor_brand'
/** What `profiles.onboarding_persona` stores. */
export type Persona = 'athlete' | 'guardian' | 'coach_organizer' | 'venue_owner' | 'sponsor_brand'
/** What `profiles.onboarding_goal` stores. */
export type Goal = 'player_card' | 'find_competitions' | 'follow_athlete' | 'manage_venue' | 'support_athletes'

export const CHOICES: readonly Choice[] = ['athlete', 'guardian', 'coach', 'organizer', 'venue_owner', 'sponsor_brand']

// One persona column serves both: the coach can create teams from it, and only a role an
// administrator grants (profiles.role) makes someone an organizer (lib/role-home.ts).
export const personaOf = (choice: Choice): Persona => (choice === 'coach' || choice === 'organizer' ? 'coach_organizer' : choice)

// The first, recommended goal of each role: the one the first screen used to pre-select.
const GOALS: Record<Persona, Goal> = {
  athlete: 'player_card',
  guardian: 'follow_athlete',
  coach_organizer: 'find_competitions',
  venue_owner: 'manage_venue',
  sponsor_brand: 'support_athletes',
}
export const goalFor = (choice: Choice): Goal => GOALS[personaOf(choice)]

// The first step right after choosing a role. Every later sign-in opens on landingFor below.
const DESTINATIONS: Record<Choice, string> = {
  // Training first (ADR-015, owner 8 Nov 2026): choose a programme before the card.
  athlete: '/training',
  // Their day (owner, 1 Jan 2027): before a child is linked or a team exists it shows the first step and
  // what they can do meanwhile on their own (AGENTS.md product rule).
  guardian: '/today',
  coach: '/today',
  // The request form (ADR-013): ask, then draft tournaments while an admin checks. An account
  // that is already an organizer is sent on to its dashboard from there.
  organizer: '/organizer-request',
  venue_owner: '/venue',
  sponsor_brand: '/sponsor',
}
export const destinationFor = (choice: Choice): string => DESTINATIONS[choice]

/** The first page of someone who has chosen their role (owner, 1 Jan 2027): a guardian and a coach open on
 * their day, an athlete where their mode starts, somebody waiting to be an organizer on their request, the
 * others on "ของฉัน". */
export function landingFor({ persona, role, mode, waiting = false }: { persona: string | null | undefined; role: string | null | undefined; mode: AppMode | null; waiting?: boolean }): '/today' | '/profile' | '/organizer-request' {
  const kind = homeKind({ persona, role })
  if (kind === 'athlete') return appModeLanding(effectiveAppMode(mode))
  if (kind === 'coach' && waiting) return '/organizer-request'
  return kind === 'guardian' || kind === 'coach' ? '/today' : '/profile'
}

type RoleRead = { data: { onboarding_persona: string | null; role: string | null } | null; error: unknown }

/** Who may become an athlete by starting a programme: someone with no role yet, or an athlete whose
 * profile is missing. A guardian, coach, organizer or admin is told instead, so nobody turns their own
 * account into an athlete's while meaning to start for a child. A failed read is never "no role". */
export function mayBecomeAthlete({ data, error }: RoleRead): boolean {
  if (error || !data || data.role === 'organizer' || data.role === 'admin') return false
  return !data.onboarding_persona || data.onboarding_persona === 'athlete'
}

/** Where /welcome goes next. A team join link (ADR-011) always brings the person back to send
 * their request; an athlete who came from a training page (the first try, owner 3 Dec 2026)
 * goes back to that programme; otherwise the role's first step (DESTINATIONS). */
export function afterWelcome(choice: Choice | null, nextPath: string, skipped: boolean): string {
  if (skipped || !choice || nextPath.startsWith('/join/')) return nextPath
  if (personaOf(choice) === 'athlete' && nextPath.startsWith('/training/')) return nextPath
  return destinationFor(choice)
}

export function savedAnswers(choice: Choice | null, sport: string, skipped: boolean) {
  if (skipped || !choice) return { onboarding_persona: null, onboarding_sport: null, onboarding_goal: null }
  return { onboarding_persona: personaOf(choice), onboarding_sport: sport, onboarding_goal: goalFor(choice) }
}

/** Where /guardian sends someone who chose another role: the role screen, opened again. */
export const CHANGE_ROLE_PATH = '/welcome?again=1'

/** /welcome skips to the next page once onboarding is done, unless the person asked to choose again. */
export const welcomeIsDone = (completedAt: string | null | undefined, again: string | undefined) => Boolean(completedAt) && again !== '1'
