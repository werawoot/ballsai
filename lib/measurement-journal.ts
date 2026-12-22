// Who the private measurement journal is for (SQL124/125, T25): an adult of 20 or more, and only
// while PRIVATE_MEASUREMENTS is switched on. ADR-016: no weight features for children, so a child,
// or an account with no birth date, is never shown the journal or a word about it.
export const JOURNAL_MIN_AGE = 20

export const journalSwitchedOn = () => process.env.PRIVATE_MEASUREMENTS === 'true'

export const journalAge = (age: number | null) => age !== null && age >= JOURNAL_MIN_AGE
