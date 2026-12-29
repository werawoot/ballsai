// The active competition window.
//
// Ranking, Hall of Fame, match results and Player Cards all read one sport and one
// season. These used to be written as 'football' and '2026' in every query, so opening
// a new season meant hunting literals across a dozen files and silently emptying any
// page that was missed.
//
// A new season is the year below, changed on 1 January once it is 07:00 in Thailand (midnight UTC), not
// before: a coach's skill assessment is stored under the calendar year in which it was accepted (default
// of athlete_skill_assessments.season), and /me shows only this season's. NEXT_PUBLIC_ACTIVE_SEASON in
// Vercel wins over the year here, so leave it unset, or a change here does nothing. The data of older
// seasons stays in place: Hall of Fame keeps its own season filter, and `/ranking` can still be pointed
// at another sport through its query string.

export const ACTIVE_SPORT = process.env.NEXT_PUBLIC_ACTIVE_SPORT?.trim() || 'football'
export const ACTIVE_SEASON = process.env.NEXT_PUBLIC_ACTIVE_SEASON?.trim() || '2027'
