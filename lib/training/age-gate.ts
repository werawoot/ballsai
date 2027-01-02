import { ageOn } from '@/lib/athlete-private'

// Who may start training alone (ADR-017 decisions 7 and 8): 11 and over. Under 11, a guardian
// confirms first: an accepted guardian link with its consent time, the proof sql/21 asks before a
// minor's profile can be public. The database refuses the same (sql/127); this says it kindly first.
export const SELF_START_AGE = 11

export const needsGuardian = (birthDate: string, today: string) => ageOn(birthDate, today) < SELF_START_AGE

/** What the schedule page shows: ask the birth date, wait for a guardian, or the days to choose. */
export function startGate({ birthDate, guardianAccepted, today }: { birthDate: string | null; guardianAccepted: boolean; today: string }): 'askBirthDate' | 'waitGuardian' | 'open' {
  if (!birthDate) return 'askBirthDate'
  return needsGuardian(birthDate, today) && !guardianAccepted ? 'waitGuardian' : 'open'
}

/** Which refusal a failed save carries, if any: sql/127's two, or sql/144's for under 20. */
export function gateRefusal(error: { message?: string } | null | undefined): 'guardian' | 'birthDate' | 'adults' | null {
  if (error?.message?.includes('HEALTH_RECORD_ADULTS_ONLY')) return 'adults'
  if (error?.message?.includes('TRAINING_GUARDIAN_REQUIRED')) return 'guardian'
  return error?.message?.includes('TRAINING_BIRTH_DATE_REQUIRED') ? 'birthDate' : null
}
