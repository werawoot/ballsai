# ADR-018: Record a score without athletes, and add a team by name

Status: **Proposed** (31 Dec 2026). The owner ordered the design ("เริ่มออกแบบการบันทึกสกอร์เลยครับ");
nothing here is built or approved yet. Task T84 in `docs/national-readiness.md`.

## Problem

An organizer cannot run a real competition day alone (AGENTS.md, "each role can use the app on its
own first"). Three things stop them, read in the code and on both databases:

1. `POST /api/match-results`, the form (`previewBlocker`) and `record_match_result_safely` all refuse a
   result with no athlete.
2. An athlete without a rank row can be named only when their profile is public, which for a minor
   needs guardian consent. Two teams of children without consent cannot have a result at all.
3. A team reaches the organizer only when a coach has an account, registers, and at least one athlete
   has accepted (`submit_tournament_team_safely`). So step 1 alone does not help an event whose coaches
   have not signed up.

What already works with no athlete in a result: the link to a fixture, standings, group places, knockout
advance and penalties (sql/56), voiding (sql/65), the public draw (sql/57), and the coach's match minutes
(sql/74). They read `match_results`, not performances.

## Proposed

### Part 1: score only (one PR, one SQL file)

- The scoreboard gets − and + for each team. That is enough to record. Naming athletes is folded below
  as optional; a named goal is part of the score, and − cannot go below the named goals.
- Rating, XP and badges change only for athletes who are named, by the rules of today. A score-only
  result changes nobody's rating, and the review step says so. No default is shown as performance.
- The result is final from the moment it is recorded, as today: athletes who join later earn from their
  next match. No adding to an old match in this version, because ratings are computed in match order.
- Same two teams, already recorded in the last 3 hours: the review step says when and what score, and
  asks whether this is another match. The database decides this under the tournament lock, so two people
  recording at once cannot both slip through. The request id (sql/60) still makes a retry harmless.
- Database: a new numbered file replaces `record_match_result_safely` so that an empty list of athletes
  is allowed, both teams must be confirmed, and an unknown role or organizer is refused, as sql/65 and
  sql/99 do. Results and performances are then written only through the functions, which the app
  already uses.
- Before the SQL is applied the app says score-only is not ready yet; results with athletes keep working.

### Part 2: add a team by name (a second PR and SQL file)

- On their own tournament the organizer types a team name; the team is confirmed at once, counts toward
  `max_teams`, and is marked "ผู้จัดเพิ่ม". No athlete names are asked for: a list of children without an
  account or consent is personal data this feature does not need.
- Such a team has no coach. It must not appear among the organizer's own teams as a coach
  (`teams.created_by` is read that way today), so it needs its own mark in the table.
- The coach registering through the LINE link stays the main path, and the only one that gives athletes
  their results.

### Later, not in this proposal

- A coach takes over a team the organizer added, through a link.
- Scores on the public tournament page when there is no published draw.

## Nationwide check (to be proven when built)

| Question | Answer in this design |
|---|---|
| Data at 100× | One insert per match; the repeat check uses `match_results_tournament_created_idx` |
| Same moment | Tournament row lock, request id, repeat check inside the lock |
| Minors' data | Score only stores team names and numbers, no athlete |
| Manual steps | None added; part 2 removes the wait for a coach's account |
| Evidence | Tests on a real Postgres, a browser flow, and a concurrent-recording test, before any claim |

## Questions for the owner

1. Build part 1 and part 2, or part 1 only? Recommended: both, one after the other.
2. Athletes who join later earn from their next match only? Recommended: yes.
