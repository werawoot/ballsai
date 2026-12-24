import { canSelfStart, getProgram } from './content'

// Asked on the server only (/login, /welcome): it reads the programme catalogue, which their client
// code does not need.

/**
 * Someone who signed in to start a programme has already said what they came for (owner, 25 Dec
 * 2026): /welcome sends them straight to its schedule instead of asking a role and a sport. Nothing is
 * saved on the way; confirming the schedule makes them an athlete (ScheduleForm), so a person who only
 * looks is still asked the next time they sign in.
 */
export function startsTraining(nextPath: string): boolean {
  const program = getProgram(/^\/training\/([a-z0-9-]+)\/start$/.exec(nextPath)?.[1] ?? '')
  return program !== null && canSelfStart(program, null)
}
