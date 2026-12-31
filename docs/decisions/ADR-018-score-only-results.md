# ADR-018: Record a score without athletes, and add a team by name

Status: **Part 1 accepted and built** (31 Dec 2026; owner: "เริ่มทำบันทึกแค่สกอร์เลยครับ"), with sql/132, which is applied
per project as the runbook's row 132 records. **Part 2 accepted and built** (31 Dec 2026; owner:
"เริ่มส่วนที่ 2 ผู้จัดเพิ่มทีมด้วยชื่อเองเลยครับ"), with sql/133, row 133 of the runbook. Task T84 in `docs/national-readiness.md`.

## Problem

Written before part 1. An organizer cannot run a real competition day alone (AGENTS.md, "each role can use the app on its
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

## Decision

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

## How part 1 was built

- The review step passes on the id of the earlier result it showed (`seenResultId`), not a yes: saying "another match"
  about one result does not cover a second one recorded meanwhile by somebody else. The confirm then answers 409 with that
  result and the same submission can go on.
- With a repeat on the screen the first button is "นัดเดียวกัน ไม่ต้องบันทึก"; recording is the quiet one, as in the mockup.
- After a 409 the figures are worked out again before the question is shown, because the other result may have moved the
  same athletes.
- `record_match_result` (sql/132) is the only way in. The functions under it (sql/60, sql/61 and the recorder) can no
  longer be called from outside, where they would skip the question.
- The coach's notices of a result and of a cancelled one speak of the named athletes only.
- **Known limit:** a score-only result can be cancelled at any time, because it moved nobody, and recorded again with names.
  An athlete who has played since is then rated for the older match last. Cancelling a wrong score has to stay possible,
  so this is left open; it is the organizer's deliberate act and both results stay in the history.
- The preview writes nothing. An athlete whose rank has no rating row gets one with the match.

## How part 2 was built

- `/dashboard/tournaments/[id]/teams` ("ทีมในรายการ"): one field, typed one name after the other, and the list of teams that
  hold a place, 30 a page. Reached from the tournament on the dashboard, from the fixtures page and from recording a result.
- The mark is the empty `teams.created_by`: no coach, so the team is in nobody's own teams, and no invitation or payment
  can start from it; the match plan page does not list it. SQL100 had made the column required for every team; it now
  stays required for all but these, which the database keeps an entry and never a draft.
- `save_added_team` and `remove_added_team` (sql/133) are the only way to add, rename and remove one. The page chooses the
  id, so a request sent twice is one team. The name, the places and the right to do it are decided under the tournament lock.
- The organizer cannot add or rename to a name the tournament already has (capitals and spaces do not count), also one a
  coach entered: two equal names cannot be told apart in the draw or when recording.
- A team can be added while registration is closed and in a tournament with a fee. The organizer collects that fee outside
  the app, and the page says so.
- **Known limits:** a team that is in the draw or has a result, cancelled ones included, can be renamed but not taken out.
  "ผู้จัดเพิ่ม" is shown on the page of the tournament's teams only. When the coach signs up after all, the team they
  register is another team, takes its own place and may have the same name, because a coach's entry is not checked for one:
  the organizer then takes the added one out, or keeps it and turns the other down if it already plays. Taking over an added
  team is still "later". A name is free text, so a child's name could be typed
  there; the field asks for the team's or school's name only.

## Nationwide check (part 1)

| Question | Answer in this design |
|---|---|
| Data at 100× | One insert per match; the repeat check reads `match_results_tournament_created_idx`: about 0.1 ms with 200,000 results in 2,000 tournaments |
| Same moment | 12 people confirming the same match at once: one result, 11 questions. 12 copies of one request: one result, one answer. Without the lock the same checks fail |
| Minors' data | Score only stores team names and numbers, no athlete |
| Manual steps | None added; part 2 removes the wait for a coach's account |
| Evidence | `sql/checks/132-sandbox-test.mjs`: 61 checks on PostgreSQL 16 with the repository's own SQL under it; `scripts/e2e/score-flow.mjs`, unit tests. Not used by a real organizer yet |

## Nationwide check (part 2)

| Question | Answer in this design |
|---|---|
| Data at 100× | A tournament has at most 256 teams that hold a place; its teams are read by `tournament_id`, a page at a time, with the count of all |
| Same moment | People adding at once, a coach entering among them: never more teams than places; never one added name twice; a retry is the same team. Without the lock those checks fail |
| Minors' data | A team name and nothing about an athlete |
| Manual steps | None added: the organizer no longer waits for a coach's account or for us |
| Evidence | `sql/checks/133-sandbox-test.mjs`: 63 checks on PostgreSQL 16; `scripts/e2e/added-teams-flow.mjs`, unit tests. Not used by a real organizer yet |

## Questions for the owner

1. Part 2, a team added by name: ordered and built on 31 Dec 2026.
2. Athletes who join later earn from their next match only: built so, as recommended when the owner gave the order.
