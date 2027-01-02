// How hard a session felt, the height, self-tests and runs are kept only for someone known to be 20 or over (owner, 2 Jan 2027:
// phase 1, until the words a guardian agrees to are approved). The database refuses the same (sql/144).
export const HEALTH_AGE = 20

export type HealthGate = 'open' | 'young' | 'birthDate'

/** `age`: whole years, or null when the birth date is not known. */
export const healthGate = (age: number | null): HealthGate => age === null ? 'birthDate' : age >= HEALTH_AGE ? 'open' : 'young'
