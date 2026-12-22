// Who the private measurement journal is for (SQL124/125, T25): an adult of 20 or more, and only
// while PRIVATE_MEASUREMENTS is switched on. ADR-016: no weight features for children, so a child,
// or an account with no birth date, is never shown the journal or a word about it.
export const JOURNAL_MIN_AGE = 20

export const journalSwitchedOn = () => process.env.PRIVATE_MEASUREMENTS === 'true'

export const isJournalAge = (age: number | null) => age !== null && age >= JOURNAL_MIN_AGE

// The data rights menu's link to the journal and its withdrawal: for every adult, also while the
// journal is switched off, so an adult who consented can always find the way to withdraw.
// Consent cannot outlive eligibility: sql/125 deletes it when the birth date goes or is under 20.
export const offerJournalLink = (age: number | null) => isJournalAge(age)
