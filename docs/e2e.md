# Browser end-to-end checks

GitHub runs every flow on each commit of a pull request, and on `main` after a merge ("Browser flows",
`.github/workflows/browser.yml`; T74, 26 Dec 2026), so a change that breaks one shows before it is merged.

`npm run test:e2e` runs every `scripts/e2e/*-flow.mjs` in turn ("Run it", below):

| Flow | What it walks |
| --- | --- |
| `athlete` | The athlete's main path (owner, 13 Nov 2026; the list below). At 14: no question of how hard it was, no runs, self-tests or height; at 20 all of them, and a birth date changed back to under 20 asks first and deletes them (2 Jan 2027, sql/144) |
| `first-try` | A guest's first try saved as the first session after sign-up, then an easier session after "very hard" (23 Dec 2026) |
| `trial` | An adult's first try: its timer and both share pictures |
| `signup` | A new account to its first schedule (24 Dec 2026) |
| `today` | Every state of `/today` on one phone screen, and the short session (24 Dec 2026) |
| `session-notice` | A coach makes and cancels a team session; the guardian finds it under the bell, opens it and answers, and both the guardian and the athlete are told it is off (SQL140, 2 Jan 2027) |
| `role-today` | `/today` of a guardian and of a coach: each state at three phone sizes with one main button, answering for a child, reminding, attendance (1 Jan 2027) |
| `keep-going` | What would make a person stop (25 Dec 2026, below) |
| `leave-and-install` | Leaving a programme, and the app on the home screen (26 Dec 2026, below) |
| `moving-drill` | The drill that moves with the timer, and the still picture where it cannot (26 Dec 2026) |
| `tap` | A tapped link that answers at once on a slow connection, and the printed card on `/card` (26 Dec 2026) |
| `days` | Other training days for a running programme, with nothing trained lost (27 Dec 2026) |
| `reminder` | The training reminder: offered, on, changed, paused, off, a guardian's, and signing out; a real push to the real service worker (27 Dec 2026) |
| `captcha` | The not-a-bot box on `/login` when it does not pass, and the other try (27 Dec 2026) |
| `slow-page` | Somebody who comes back on a slow connection (26 Dec 2026; "Findings") |
| `about` | Where the training comes from: `/about` from the home page, the drills and the old `/impact` (28 Dec 2026) |
| `coach` | A coach's own team (15 Nov 2026, below) |
| `guardian` | A guardian's page: the form, a refusal, a waiting child, a linked child first, unlinking (1 Jan 2027, below) |
| `consent` | Three separate consents with a made-up version of the words on: boxes, words that change meanwhile, giving and taking back, a session without the effort question, an adult alone (1 Jan 2027, sql/138) |
| `ranking` | The ranking follows the profile: opened, closed, opened again, and the guardian's consent taken back, each seen by a visitor at once (1 Jan 2027, sql/135) |
| `registration` | Entering a tournament, paying and being confirmed (19 Nov 2026, below) |
| `added-teams` | An organizer adds teams by name: add, rename, take out, record a score between them; their own tournament page leads there, not to entering a team (31 Dec 2026, ADR-018) |
| `score` | Recording a match: a score alone, the question about a repeat, athletes named (31 Dec 2026, ADR-018) |

Each drives a real Chromium against a production build of the app. The app talks to
`scripts/e2e/mock-supabase.mjs`, an in-memory stand-in for Supabase auth and PostgREST, so nothing
touches Staging or Production and no account or key is needed.

The athlete flow, in order:

1. `/training`: choose the goal "คุมบอลดีขึ้น"; one current goal row, `ball_control`.
2. Open the first unlocked programme, "เริ่มโปรแกรมนี้", set a schedule that includes today;
   one active enrollment.
3. Session: tick every drill (no pain question since 11 Dec 2026), "ซ้อมเสร็จ"; one check-in. The same session,
   opened in a second tab beforehand, is then finished there too: it reaches the unique key
   (23505), shows "done", and there is still one check-in.
4. Open the session again the same day: "วันนี้ซ้อมแล้ว".
5. `/progress` shows "1 ครั้ง" (not "11 ครั้ง") and the goal.
6. `/progress/tests`: juggling 12 (one row of 12), then corrected to 15 the same day (one row of 15).
7. The juggling history lists 15; delete it; the row is gone from the data and from the list.
8. `/profile`, no results: "ลองวัดพัฒนาการครั้งแรก", 3 tests (born 2012-03-04, so the 12+ long
   jump is open).
9. `/profile` with juggling 30 days old and the others 3 days old: "ถึงเวลาทดสอบแล้ว", 1 test.
10. Signed in as the child's accepted guardian, `/guardian/[athleteId]/progress` shows the child's
    name, "1 ครั้ง" and the goal, with no form, input or button (the language switch aside).
11. The same guardian on another child's id gets a not-found page that names no child.
12. On a slow connection (page data held 4 s), changing the goal waits for the page with no
    full load before the 6 s ceiling.
13. No script error in any tab, and the app asked the mock for nothing it does not know.

Clicks wait until React has attached its handlers to the element, then click once; a click that
does nothing fails. On every page axe-core runs the WCAG 2.1 A/AA rules once animations that end
have ended (at most 2 seconds), and the run fails on any serious or critical finding. Moderate and
minor findings are printed, not failed. One rule is asked our own way (`harness.mjs`, 27 Dec 2026): that a button, link or tab
with an `aria-label` has the text on it in that label (WCAG 2.5.3), because axe compares word by word and Thai has no spaces between words. Text over a photo or a gradient cannot be measured by axe
("incomplete"); the run prints how many such elements it saw (60 on 13 Nov 2026), and those need a
person's eye.

## The keep-going flow

`scripts/e2e/keep-going-flow.mjs` (owner, 25 Dec 2026) walks what would make a person stop:

1. With LINE's user agent, `/login` offers the phone's browser (`openExternalBrowser=1`, the same `next`) and
   the email code, with no Google or Facebook button; once LINE has stayed anyway, it names the menu instead.
   `/training/try` says the same before the first drill, and nothing in an ordinary browser. Someone who has
   already trained there is told that the email code keeps that result.
2. The last of sixteen sessions: the screen lock is asked for, and again after another app was open; a
   reload mid-way offers "ฝึกต่อ" at the same drill, paused; the back button keeps it too.
3. With no signal the save says it failed; after a reload the same result is still there, saved once. Left
   until the next day, it is offered on `/today` and saved on its own date.
4. "ครบโปรแกรมแล้ว!" on the session, then on `/today`, with the next programme first. Another round marks the
   old enrolment `finished`, starts tomorrow, keeps all sixteen check-ins, and `/profile` and `/progress`
   still count them.
5. Three sessions of sixteen and ten weeks later: "จบโปรแกรมแล้ว ไปต่อกัน" and another round first, on `/today`,
   `/training` and the programme page; the session page sends to a new schedule. Never "วันนี้วันพัก".

Not walked: LINE itself. Whether a real LINE opens the link outside has to be tried on an iPhone and an
Android phone.

## The leave-and-install flow

`scripts/e2e/leave-and-install-flow.mjs` (owner, 26 Dec 2026) walks what a tester meets in the first two weeks:

1. The programme page says "ซ้อมแล้ว 2/24 ครั้ง" and asks before stopping; "ซ้อมต่อ" leaves it running. Focus follows
   the question, the way back and the result.
2. With no signal, or a database that times out, nothing is stopped. Then a session this phone still held is saved on
   its own date first, and the enrolment is `stopped`; `/progress` still counts all three sessions, 25 minutes and 3 days in a row.
3. Another programme chosen that day, already trained, starts tomorrow: its page says when, and its session page does
   not open today. Two days into it, `/progress` still shows the days trained in the old one.
4. A session the database refuses (sql/127, the guardian link ended) and one half done today are named before anything
   stops; only the next press stops. An update that changes no row says "หยุดไม่สำเร็จ".
5. A fourth programme is refused with a link to the running ones (the mock keeps sql/63's limit of three and stamps
   `updated_at`).
6. Android: the browser's prompt is held back on another page and asked once from the card on `/today`; after that
   the card is gone. iPhone: the steps are named, and closing them is remembered. Nothing beside the start button,
   on a computer, or before a first session.
7. Opened from an iPhone's icon (`navigator.standalone`), `/login` has the email code and no Google or Facebook.
   The icon opens `/today` for a coach, a guardian and an athlete in training mode, and `/profile` for an organizer;
   "ของฉัน" still opens for each of them, also when it was asked for while signed out. Somebody waiting to be an
   organizer opens on `/organizer-request`, and on `/today` again once it is answered. On "ของฉัน" the delete-data card
   is one closed line, which its link opens each time it is tapped, and so does an address ending in `#delete-data`.
8. Chromium's own check (`Page.getInstallabilityErrors`) has no objection but the private window it runs in.
9. A drill names its source in Thai. Every kind of answer carries the four security headers, and a page on another
   address that frames `/login` shows nothing.

Not walked: a real phone. Installing, and signing in from the icon, have to be tried on an iPhone and an Android phone.

## The coach flow

`scripts/e2e/coach-flow.mjs` (owner, 15 Nov 2026) walks a coach's own team, on the same harness
(`scripts/e2e/harness.mjs`) and mock:

1. A coach makes a team with no tournament (`create_my_team`); one club team row, and the page
   moves to it.
2. The team page shows the team, "no requests yet" and a join link (`my_team_join_link`).
3. Signed in as the athlete with no birth date, the link's page asks for it before anything is sent (sql/134, ADR-017
   decision 24); with a date under 11 and no guardian it shows the three guardian steps, says when no request is there
   yet, and leads to the request once there is one. Still nothing is sent to the coach. Accepting the guardian leads back
   to the team, and the request is then sent once; so it is for an adult back from signing in who types their date.
   With a birth date the page shows the team; "ขอเข้าทีม" writes one pending request. Asking again writes nothing. A coach
   accepting somebody who cannot join yet is told that, and not why.
4. The coach sees the request and accepts it; the athlete is an accepted member and the request
   is closed.
5. The team page's five parts (31 Dec 2026): with a player and nobody waiting it opens on the sessions;
   each part is one tap away with no request, a typed announcement is still there on coming back, a
   reload opens the same part, and at 320 pixels the tabs fit and stay in reach. A save after
   a change of tab reads the page once and leaves the coach where they were: with the open part in the
   query (`?tab=`), Next drew the page again from its top, so it is kept after the `#`. An old link to
   `#tp-join` opens the part that holds it, and printing from any part prints the team sheet. "บันทึก" asks what to
   record (a note, minutes, skills), shows that form alone, and keeps a half-written note while another is looked at.
6. The coach deletes the team: the confirm button stays off until the team's name is typed,
   then the team and its members, link, requests and staff rows are gone and the page moves to
   `/team-members`.

With a team, `/team-members` keeps the email invitation and a second team folded (1 Jan 2027), and the home's link to
`/team-members#create` opens the second. On the team page LINE is the main button; renewing and closing the link are folded.

Asking again (step 3) waits for the app's own answer and requires `already_requested`. Not
walked: the coach's direct invitation by email (`/api/teams/[id]/members`, `invite_team_member`),
assistant coaches. Tournament entry, and answering an invitation with no birth date yet, is the registration flow below.

The mock's team functions check a subset of what sql/78, sql/79 and sql/83 check (owner,
persona, name length, draft roster, the typed name, one pending request per athlete) and raise
the same codes for those. Not modelled: control characters in a name, a team with a payment,
results or verified fields, a pending invitation turned into a join, the 30-day expiry and the
request caps, the tournament-roster clash, and notifications. The flow reaches none of them. The team pages' lists that are empty in this flow (events, news,
plans, notes, minutes, staff, entries) answer an empty list.

Ten runs back to back on 15 Nov 2026, after the fixes below: 10 of 10 passed every step.

Each run uses its own made-up client address (`x-real-ip`), because the app's rate limit counts
per address: ten runs back to back from one address tripped the join limit on the tenth ("ทำรายการ
บ่อยเกินไป"), which is the limit working. It also showed that every API limit is per IP only, so
people sharing one address (a venue's Wi-Fi, carrier NAT) share one allowance: task T65 in
docs/national-readiness.md.

First runs (15 Nov 2026) found and fixed two accessibility errors on the team page:
- The LINE share button had white text on LINE green at 2.26:1. It now has the page's dark ink
  (`--ui-ink`) on the same green, at 8.5:1.
- The roster table scrolls sideways and could not be reached by keyboard. It is now a focusable,
  named region.

## The guardian flow

`scripts/e2e/guardian-flow.mjs` (owner, 1 Jan 2027: the easiest-first rule) walks `/guardian`:

1. With no child the form is the page. An email with no account is refused beside the button, on the screen, and the
   email stays.
2. A request writes one pending link; the page becomes "ลูกของฉัน" at once, says what the child does next, and offers the
   link for LINE. The child's name is not shown before they accept, as RLS has it. The request can be taken back in two
   taps: the child's profile stays as it was, the form is there again, and asking anew opens the same row.
3. The child accepts in their own account while the guardian's page still says waiting: cancelling there ends nothing and
   says so. The guardian then sees the child first, the sessions of the last seven days
   (two of three made-up ones fall inside) and the way to their progress, all on the first screen; the form is folded.
4. Another child can be asked for from the fold; asking again for the linked one says so, on the screen, and leaves the
   link as it is; unlinking the only child brings the form back.

Not walked: two children linked at once, and the team panels between the card and the form (`tests/guardian-page.test.ts`).

## The registration flow

`scripts/e2e/registration-flow.mjs` (owner, 19 Nov 2026: "ทำข้อ 4") walks entering a team in a
free tournament, on the same harness and mock. The flow seeds one open tournament
(`createHarness({ tournaments: [...] })`).

1. A coach opens the tournament, presses "สมัครทีม", names the team and lands on
   `/team-members?team=…`; one `entry` team in `draft` for that tournament
   (`create_tournament_team_safely`).
2. A second team in the same tournament is refused with "คุณสร้างทีมสำหรับรายการนี้แล้ว"; still
   one team.
3. The submit button is off and says why while nobody has accepted.
4. An invitation to an email with no account is refused ("ยังไม่มีบัญชีนี้ในระบบ") and writes
   nothing; the athlete's email writes one pending invitation (`invite_team_member`).
5. Signed in as the athlete, `/team-members` shows the invitation; "เข้าร่วมทีม" accepts it
   (`respond_team_invite`).
6. The coach submits; the page moves to the tournament's last step ("ส่งสมัครแล้ว") and the team
   is `pending` (`submit_tournament_team_safely`).
7. Submitting again answers 409 `teamAlreadySubmitted`; another account (the guardian) gets 403
   "คุณไม่มีสิทธิ์ส่งสมัครทีมนี้" (the permission check comes first, sql/99).

Then, in a second tournament with a fee (500, with the organizer's PromptPay):

8. The team is entered, the athlete invited and accepting, and the team submitted, as above; the
   page moves to the payment step.
9. The payment step shows the amount, the organizer's PromptPay and the team's name.
10. A file that is not an image, posted to the route as the page would, is refused ("สลิปต้องเป็นไฟล์ JPG, PNG หรือ WEBP"); nothing is
    stored and no payment row is written.
11. A PNG chosen in the file input and sent with "ส่งสลิปให้ผู้จัดตรวจ" shows "ส่งสลิปแล้ว": one
    `pending` payment of 500 by the coach, whose `slip_url` is the object path in the private
    `slips` bucket, never a public URL (AGENTS.md rule 6), and the file is in that bucket.
12. A second slip for the same team, posted to the route, is refused at the route's own check for
    an existing payment ("ทีมนี้มีรายการชำระเงินอยู่แล้ว"); still one payment and one file.

Then the organizer of both tournaments (owner, 21 Nov 2026: "ทำข้อ ข"; `E2E_ORGANIZER`,
`profiles.role` `organizer`):

13. `/dashboard` lists both teams waiting: the free one with no payment block and its "ยืนยัน"
    button, the paid one with ฿500, "รอตรวจสอบ", "ยืนยันทีมและการชำระ", and the slip image, which
    loads through `/api/payments/<id>/slip`.
14. That route redirects (307) the organizer and the coach who paid to a signed URL in the
    `slips` bucket, asked for 60 seconds (`expiresIn` 60), that serves the same PNG and stops once
    expired; the athlete and the guardian get 403; no public object URL is ever asked for.
15. The coach who paid cannot confirm their own payment (403); nothing changes.
16. "ยืนยันทีมและการชำระ" confirms the payment and the team together (`confirm_payment_safely`);
    the card leaves the queue. Calling the route again answers 200 and writes nothing.
17. The free team's "ยืนยัน" confirms it (`/api/teams/<id>/status`); the coach posting the same
    gets 403 first. The queue is empty.
18. Before step 16, the paid team posted to `/api/teams/<id>/status` as confirmed answers 409
    `teamPaymentRequired` and stays pending; after step 17, posting either team as rejected
    answers 409 `teamStatusLocked` and both stay confirmed (sql/102).

Mutation check (21 Nov 2026): with the slip route letting every signed-in account read, step 14
fails (the athlete got 500, where Storage's own rule refused the signature, instead of 403).

Not walked: rejecting a team, capacity, an organizer or admin submitting, a second organizer
(the coach in step 17 is refused for their role, not for the tournament), two confirmations at the
same moment, and the bucket being private (`public = false`).

The status rules of sql/102 (owner, 21 Nov 2026), in the mock as `teamStatusRefusal` and in
`confirm_payment_safely`: before its payment is confirmed, the paid team cannot be confirmed by its
status (409 `teamPaymentRequired`); once confirmed, neither team can be rejected (409
`teamStatusLocked`).

The mock's four entry functions check what sql/20 and sql/99 check that the flow can meet
(persona, name length, open tournament, one team per coach per tournament, owner or organizer,
draft roster, account and athlete profile of the invitee, one roster per tournament, accepted
member, capacity) and raise the same codes. A slip goes to an in-memory `slips` bucket
(`state.storage`: path, type, size, owner; only that bucket, no overwrite, and the
`slips_insert_own_team` rule of sql/142: signed in, for the caller's own team that is waiting to pay, named as
the payment route names it, refused as Storage does with HTTP 400 and statusCode 403). The bucket being private
(`public = false`) is not modelled. A payment needs a submitted team (`payment_team_pending_guard`,
sql/20) and is one per team (sql/80); the flow does not reach either rule, because the route
checks the team's status and an existing payment first, and those are what step 12 meets. The athlete's invitation comes through
`my_team_hub` and `my_team_memberships`, as on Production: the mock answers both (and
`my_profile_home`) from its own `team_members`, `teams` and `tournaments` rows, in the column
shape of sql/82, sql/91 and sql/92. Only the memberships are modelled in the hub; its other nine
lists are empty in these flows.

For the organizer, the mock adds (scripts/e2e/mock-supabase.mjs):
- the signed URL of a slip (`POST /storage/v1/object/sign/slips/...`) under
  `slips_read_owner_organizer_admin` (sql/142): the uploader, an admin, or the
  organizer of the tournament a payment with that slip belongs to; the URL serves the stored bytes
  until it expires (`state.signedUrls`);
- `confirm_payment_safely` with that function's checks (organizer or admin, the payment's
  tournament) and no change on a second call;
- `teams_update_organizer_admin` on a team update: other rows are left out silently, as RLS does;
- PostgREST embedding for these reads: `tournaments(...)` and `tournaments!inner(...)` on teams
  and payments (live tournament row; `!inner` drops rows without one), filters on
  `tournaments.organizer_id`, and `profiles:created_by(email)` on teams.

The app counts the registration limit per account since T65 (5 per 10 minutes). Every run signs
in the same coach and makes three registrations, so a second run on one server within ten minutes
gets "ทำรายการบ่อยเกินไป" on its third (the tournament with a fee), and that step fails. Restart
`next start` between runs, or wait.

First runs (19 Nov 2026) found and fixed:
- **A coach could not send an invitation while entering a tournament.** On `/team-members` the
  draft entry's card is glass (`backdrop-filter`, team-glass.css), which makes it the containing
  block of a `position: fixed` child. The registration dock (`.tn-dock`) was laid out inside the
  card, on top of the "ส่งคำเชิญ" button, at every scroll position (a one-off probe at 390 and 768 px: `elementFromPoint` at the button's
  centre was the dock's submit button; the flow itself runs at 390 px, where a covered button fails
  its click). Inside that card the
  dock now stays in the flow (`.tm-page.gl .tm-invite .tn-dock`, team-glass.css). Own teams have no
  dock and were not affected.
- The month on the red date badge (registration steps) was grey on red at 1.01:1, because
  `.tn-summary small` came after `.tn-date small`. It is white now, 5.89:1.
- The "วางแผนก่อนแข่ง" link on `/team-members` was 4.16:1; it is `--gl-green-ink-on-tint` (#0B6B36,
  app/glass.css), 5.09:1.
- The date-badge fix (tournaments.css) also reaches the registration steps, which keep the old
  look (ADR-014): it gives back the white the badge was meant to have, nothing else.

## How faithful the mock is

- `set_my_training_goal`, `record_my_self_test` and `delete_my_self_test` check what sql/95 and
  sql/96 check (signed in, known goal or test, value range, athlete row, long jump from 12 by
  `athlete_profiles.birth_date`) and raise the same codes. Locks are not modelled.
- Unique keys as in sql/63 and sql/96, including the partial index of one *active* enrollment.
- No RLS: every row is visible to the caller named by the bearer token. Access rules are checked
  by `npm run security:rls` and `scripts/rls-browser-check.mjs`, not here.
- A table, function or filter operator it does not know is answered with 501 and fails the run.
  Tables the pages read that this flow has no rows for are listed in `EMPTY_BY_DESIGN`.
- `select` is ignored: whole rows come back, with the guardian link's embedded profile written in.

## Run it

```bash
npm run build:e2e                    # the app, built for the mock
npm run test:e2e                     # every flow
npm run test:e2e -- coach signup     # only these
```

`scripts/e2e/run.mjs` finds the flows by their names (`*-flow.mjs`), so a new one runs in CI from its first commit.
It starts and stops the app for each on port 3100, always from `.next-e2e`, the build whose database is the
mock, and runs all of them even when one fails.

The build for these flows has a made-up Turnstile site key, so `/login` shows the not-a-bot box, and the harness stands in
for Cloudflare's script, which passes at once. Production has no key yet (T19) and shows no box: **no flow walks
its login page as it is today**, only the same page with the box on it.

Playwright and `axe-core` are pinned dev dependencies; Dependabot brings newer ones, and with them a newer
browser, as a pull request that runs the flows. On a computer without the browser, once:
`npx playwright install chromium`. A cloud session has one installed and must not install another: when
its version is not the pinned one, set `PLAYWRIGHT_MODULE=$(npm root -g)/playwright/index.mjs`.

Screenshots of failed steps and the app's log go to `.e2e-out/<flow>/`. In GitHub they are the file
`browser-flows` under the failed run, for seven days. To run one flow by hand against an app already running:
`node scripts/e2e/coach-flow.mjs`, with `E2E_BASE_URL` for another address and `E2E_OUT` for another folder.
The mock listens on port 54399. `E2E_MOCK_DELAY_MS` makes the mock answer every
request that much later, as a database across a network would, so reads a page makes one after
another show up as separate rounds in the trace (T59). In the trace, `mock` is a request from the
app's server render and `mock-b` one from the browser tab.

`scripts/e2e/request-count.mjs` uses it to print, for each role and for `/profile`,
`/team-members`, `/guardian` and `/career`, how many data reads the page's render sends and in how
many rounds, and how many Supabase Auth calls come with it (T59, T62). It is a measurement, not a
check, and is not part of `npm run test:e2e`. It sets `E2E_MOCK_DELAY_MS=50` itself unless given:

```bash
NEXT_DIST_DIR=.next-e2e npx next start -p 3100 &
node scripts/e2e/request-count.mjs
```

## Limits

- A push to a branch with no pull request does not run them.
- One browser, Chromium, on Linux: Safari's engine is not run.
- Organizer and admin pages are not walked.

## Reading a failure

A failed step prints a screenshot path and every request during the step, in order, with its
time from the step's start: `mock` lines are reads and writes the app made, `browser` lines are
the page-data requests (`rsc`, `prefetch`) and what became of them (`headers`, `done`,
`aborted`).

## Around midnight in Bangkok (2 Jan 2027)

Three steps failed on runs at 23:45 to 00:01: the day changed half-way, or a page's fake clock ran into tomorrow. A flow that would
start in the last two minutes of the day now waits them out (`run.mjs`), and a fake clock starts 50 minutes back (`fakeClockStart`).

## Findings (26 Dec 2026)

- **A page could be drawn twice, and what was typed until then was lost.** Found while making these flows
  run in CI: one run in seven of the coach flow failed with React's error 418, although the server sends the same page
  every time. A page arrives in pieces. When its scripts are already in the browser's cache, React starts before the
  last piece is there; the React inside Next 15.5 (a 19.2 from August 2025) then goes on from the wrong place, takes
  the server's page for another one, throws it away and draws it again. It is a bug of that React, fixed in 19.3
  ([facebook/react#35494](https://github.com/facebook/react/pull/35494); the same finding in
  [react#37584](https://github.com/react/react/issues/37584) and
  [AutoGPT#17564](https://github.com/Significant-Gravitas/AutoGPT/pull/17564)). Next has the fix from 16.2.0; 16.1.7
  and the newest 15.5 (15.5.31) do not.
- Until 27 Dec 2026 a rule in `next.config.js` put those lines of React 19.3 into the browser's scripts while the app was
  built. Next.js 16.5.3 (T77) brings a React that has them, so the rule and its file are gone.
- **Since Next 16 the flow no longer proves that fix.** Next 16 sends a page's data in one script when the server has it at
  once, where 15.5 sent 17. `slow-page-flow.mjs` cuts it up again as a slow server would, and with React's fix taken out of
  a scratch build no page was drawn twice either (253 stops on four pages). It stays because what it checks is what
  matters: wherever a page stops on the way, the page that is already there stays.
- Measured on a busy machine with the scripts in the cache, loads that were drawn twice, before and after:

  | Page | Before | After |
  | --- | --- | --- |
  | `/training/u10-foundation-01` | 20 of 91 | 0 of 91 |
  | `/profile` | 18 of 105 | 0 of 95 |
  | `/team-members/<id>` | 73 of 579 | 0 of 105 |
  | `/` | 2 of 156 | 0 of 147 |
  | `/today` | 0 of 128 | not measured again |

  A message typed on the coach's team page before the page was whole was gone each time it was drawn twice (3 of its
  20 pieces to stop at); with the fix, never. How often it happened on people's phones is not known.
- With Next 15.5, `slow-page-flow.mjs` stopped two pages after every one of their 17 pieces, once React had started.
  Without the fix it failed in 12 of 12 runs, on both pages; with it, it passed in 12 of 12.
- Read in the npm packages themselves: the fixed lines in `react-dom` 19.3.0 and `next` 16.2.0 and 16.5.3, their absence
  in `next` 15.5.28, 15.5.31 and 16.1.7. The links come from search results and were not opened.
- **A coach's answer to the last join request went away with the request.** "รับ … เข้าทีมแล้ว" stood on the page only
  until the page was read again, about 45 ms in the trace, and one run of the coach flow missed it. It stays now
  (`JoinRequestsPanel.tsx`), and the flow checks that it does.
- The five other lists that dropped such an answer with their last row (`StaffInvitesPanel`, `MyEntriesPanel`,
  `AthleteSkillInbox`, `AthleteAttestationInbox`, `MyCoachNotesPanel`) keep it since 27 Dec 2026, and so does the part of
  the page around them. The `days` flow answers a last staff invitation; `tests/last-row-message.test.ts` guards the
  lists themselves.
- The ten flows were run as if on each day of the week, 26 December to 1 January (the clock moved in the app, the mock
  and the browser), four at a time on the final code: 70 of 70 passed. None depends on the day.
- On GitHub the ten take three and a half minutes, and the whole job five and a half (first run, 26 Dec 2026).

## Findings (13 and 14 Nov 2026)

Fixed:

- Red text on the dark Matchday training pages (the drill timer, the source link) was 2.95:1. It
  now uses the Matchday text red `--ui-red-text` `#ff5a5a` (5.5:1 or more).

Open:

- **A tap before hydration does nothing.** Right after `/training` loads, a tap on a goal comes
  before React has attached its handlers and is lost, with no sign (seen in 1 of 5 runs before
  the test waited for hydration). It applies to every client button, and lasts longer on a slow
  phone. Ways to close it need the owner's choice (a form that works without JavaScript, or
  buttons shown as not ready until hydrated).
- **A page sometimes did not update after a write** (diagnosed 14 Nov 2026; fixed on every
  step, with a fallback on the four navigations after a write, whose cause is still unknown). The write always reaches the data; what fails is the page's fresh-data request (React Server
  Component request), which Next cancels (`net::ERR_ABORTED`), so the screen keeps the old data
  until the next reload. Evidence from the step traces (a failed step prints every request in
  order; see "Reading a failure" above):
  - **`router.replace()` then `router.refresh()` at once** (GoalPicker, ScheduleForm,
    DeleteTeamPanel, OnboardingFlow): both requests went out together and both were cancelled.
    Reproduced alone on the goal tap: 2 of 30 and 1 of 40. Fixed on 14 Nov: one call through
    `goFresh()` (`lib/fresh-navigation.ts`), and `tests/fresh-navigation.test.ts` fails if the
    pair comes back.
  - **`router.refresh()` alone** (self-test save and delete, history delete): cancelled once its
    headers arrive, seen in the full flow only. Fixed on 14 Nov by not depending on it: the
    self-test card shows what was just saved or deleted (`savedSelfTestSummary`,
    `removedSelfTestSummary`) until the page's own data arrives, and the history list drops a row
    once its delete succeeds (with the empty message when none is left).
  - **A navigation after a write can still stick: covered by a fallback, cause not known.** With
    one call, Next still cancels the navigation now and then, or leaves it pending after its data
    has arrived: seen on the goal step (always beside a programme-card prefetch) and on the
    schedule step (3 of 20 runs on 15 Nov, the session page's data in, no move). Every
    navigate-after-write now has a fallback (owner, 14 and 15 Nov 2026): it runs in a React
    transition, and if the browser is still on the page it left 1.5 s after the navigation ended,
    or 6 s after it started, the destination is loaded in full, once
    (`lib/use-fresh-navigation.ts` for the schedule, team delete and onboarding; GoalPicker checks
    the goal on screen with the same timings). "Left the page" rather than "reached the
    destination", so a server redirect elsewhere (an organizer sent on from `/organizer-request`
    to `/dashboard`) is not reloaded. A navigation still on its way under 6 s never reloads: the
    run's slow-connection step holds `/training` data for 4 s and fails on a full load before the
    ceiling. The run prints a `NOTE <step>:` line each time a fallback fires (a full load the test
    did not ask for; a server redirect's hops are not counted).
  - **What the slow step's ceiling loads are.** When the fallback fires on the slow step, the
    page's data had arrived at 4 s and Next had still not moved by 6 s: a stuck navigation, the
    same as on the other steps, not a slow one cut short. With a 12 s ceiling (data at 5 s) the
    same step was still stuck at 12 s in 8 of 20 runs.
  - **Not walked by the e2e run:** the team delete (coach pages) and onboarding fallbacks; they
    share the hook the schedule step proves.
  - Rates in the full flow (20 runs each unless said):
    - Before any fix: 5 of 20 runs (13 Nov), 4 of 10 and 1 of 12 (14 Nov) failed a step (goal,
      schedule, session, self-test or history).
    - One router call and local display (14 Nov): 14 of 20 passed every step; the other 6 failed
      only the goal step.
    - Goal fallback on a 3 s timer (14 Nov): 20 of 20; reload in 4.
    - Goal fallback with a 12 s ceiling (14 Nov): 11 of 20; the stuck navigation outlasted the
      test's 10 s wait. Dropped.
    - Goal fallback with a 6 s ceiling (15 Nov): 17 of 20; the 3 failures were the schedule step.
    - Fallback on every navigate-after-write, 6 s ceiling (15 Nov): **20 of 20 passed every
      step**. The fallback fired on the goal step in 6 runs, the schedule step in 5, and at the
      ceiling of the slow-connection step in 9 (never before it).
    - The same after the review fixes (arrival on leaving the page, once-only load, redirect
      hops not counted; 15 Nov): **20 of 20 passed every step**. The fallback fired on the goal
      step in 7 runs, the schedule step in none, and at the slow step's ceiling in 5.
- **A form sent before hydration put its fields in the URL** (found and fixed 15 Nov 2026). A
  form handled by `onSubmit` with no method is sent by the browser as a GET to the same page when tapped before React has hydrated, so every named field lands in the
  URL (history, server logs, Referer): an organization invite's email, a venue's phone number
  and address, a coach's note and reason about an athlete, booking messages. All 20 such forms
  now say `method="post"`; their handlers already call `preventDefault()` first, so nothing
  changes once hydrated. Checked on the e2e build: a form POST to a page (`/progress/tests`,
  `/organizer-request`, `/training`) answers 200 with the page itself, so an early tap reloads the
  page with nothing in the URL (the typed values are lost, as with a reload).
  `tests/form-submit-before-hydration.test.ts` fails on a new form without it.
- **Root cause found: the root route skeleton** (15 Nov 2026). With `app/loading.tsx` around every
  route, a navigation after a write stuck now and then: its data arrived and React never
  committed. Ruled out first: no stylesheet, script or font left loading; no
  `AbortController.abort()` from the page (the `aborted` the trace shows is Playwright's word for
  a stream the page stopped reading, and successful navigations show it too); no router call
  outside a user action. A/B on the same build: with the skeleton, the fallback reloaded on the
  goal step 7 times and at the slow step's ceiling 5 times in 20 runs; without it, 0 in 40 runs
  (20 probe runs, then 20 runs of this script). The skeleton is removed (owner, 15 Nov 2026);
  `glass.css` moved to `app/layout.tsx`; 13 pages screenshot before and after differ in 0.00% of
  pixels (screenshots in the session, not in the repo). The fallbacks stay as a guard, and a
  navigation started by code now shows the bar's progress line (`announceNavigation`). Final
  20 full runs on the reviewed code (15 Nov 2026): 20 of 20 passed every step, no fallback fired,
  no browser error.
  **Open:** in the 40 runs one React hydration error (#418) showed once, in a probe run that did
  not record the page. Its cause was found on 26 Dec 2026 ("Findings (26 Dec 2026)", above).
  **Not measured:** without the skeleton a server page sends nothing until its data is ready, so
  a URL typed on a slow page shows a blank wait instead of the skeleton; the mock answers at
  once, so the e2e run cannot measure it.
- **Not-found pages are real 404s now.** Under the root skeleton `notFound()` streamed a 200 with
  a noindex meta; without it, a guardian on another child's id and an unknown self-test get 404.
  The e2e check now requires 404.

### Adult guest trial on mobile

`npm run test:e2e -- trial` checks the 18+ warm-up and ball skills
switch, the finish button at four viewport sizes, a delayed timer callback, pausing,
skipping and sharing actual PNG bytes in both aspect ratios. A stub receives the files
instead of launching a native share sheet. Check the native sheet on a real phone before filming.

The athlete flow also simulates a missing SQL123 column on an isolated tab. The legacy
check-in must display a warning. The normal save must return the exact seconds displayed
on the finish screen and the selected effort before the app confirms the time.
