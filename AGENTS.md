# AGENTS.md — BallDoenSai.com

Read this before touching anything. Full context lives in two documents:

- [`README.md`](README.md) — vision, current status, routes, SQL inventory, handoff
- [`docs/closed-beta-runbook.md`](docs/closed-beta-runbook.md) — SQL apply order, storage,
  roles, the W1 pilot script, security and monitoring checks

Repository name is `ballsai`. The product name is **DOENSAI.com** (owner, 24 Oct 2026; it was
BallDoenSai.com, which some files still say: see ADR-014 for what has not moved yet). It is a Digital
Sports Identity platform for Thai youth footballers: every verified match result must
turn into Player Card, Power Rating, XP, Badge, Career Timeline, Highlight and Hall of
Fame. Users are minors, their guardians, coaches and tournament organizers.

## Hard rules

1. **Never** commit or print secrets. Do not read, edit, or echo `.env.local`. Google
   OAuth client ID/secret live in the Supabase dashboard, not in the repo.
2. Database changes target Supabase project ref **`hivedzrwrrcnjrlirhtv`** only. Verify
   the project ref before proposing SQL. Applying SQL to another project has caused real
   risk before.
3. **Never edit an SQL file that has already been applied.** Every schema or function
   change is a new file in `sql/`, then added to the runbook table with its order and
   dependencies. `sql/` is the record of what production looks like.
   `sql/apply-closed-beta-2026-08.sql` is only a convenience bundle of steps 13–16 for a
   single paste; add new work as its own numbered file, never inside the bundle.
4. Do **not** apply `sql/supabase-rls-private-slips.sql`. `sql/production-hardening.sql`
   already makes the `slips` bucket private with a newer policy, and the private-slips
   file would overwrite the optimized `profiles` policies. Do not apply
   `sql/sample-data.sql` outside a demo environment.
5. Demo data renders only when `NEXT_PUBLIC_SHOW_DEMO_DATA` is exactly `true`. Closed
   beta and production run on real data.
6. Payment slips are private. The app stores an object path and serves a 60-second
   signed URL after checking the viewer. Never switch a slip to a public URL. Athlete
   photos (`athlete-avatars`) follow the same rule: store the object path and show it
   through `lib/athlete-avatar.ts`; never `getPublicUrl` (T51, SQL62).
7. The visual language is the light glass design of
   [ADR-014](docs/decisions/ADR-014-light-glass-design-and-doensai-brand.md) (owner, 21 Oct
   2026): white and pale-green glass, green `#16E06E`, navy `#0B1220`, `app/glass.css`,
   on every page since 31 Dec 2026 (`tests/glass-everywhere.test.ts`). A new working page (a list, a
   form, a desk) starts from `components/GlassPage.tsx`; do not bring the old dark/red or cream look
   back. Photos are real and licensed only, recorded in
   `docs/photo-credits.md`, never a stock photo as a venue cover or of a child, and never a
   drawn stand-in. One exception (owner, 23 Oct 2026): the athletes image the owner made with
   an AI tool, with no brand mark, beside the line on `/login` only (`LOGIN_ART`), and its
   blurred light corners, with no person, in that page's background. Do not use
   it anywhere else. A second exception (owner, 20 Dec 2026): the generated football
   player `public/training/stadium.webp` (component `Pitch` in `app/training/Stadium.tsx`)
   as a training illustration on `/`, `/today`, `/progress`, `/training/try` and the guided
   session only. It always carries the visible label "ภาพประกอบ" / "Illustration", and is
   never shown as a real athlete: no name, stats, Player Card, profile, tournament or Hall
   of Fame. Any other generated picture of people needs the owner's approval first, one
   image at a time.
8. For any athlete-facing data, answer "where does this come from and how verified is
   it": `self` / `coach_verified` / `performance_verified`. Never present a default value
   as performance. A card without a `player_ranks` row is a STARTER card and says so.
9. A public athlete profile needs a birth date, and a minor needs recorded guardian
   consent. This is enforced in `app/profile/EditProfileForm.tsx` **and** by a database
   trigger (`sql/guardian-consent-enforcement-v1.sql`). Never weaken either side. The
   admin password form lives at `/login?admin=1` and must stay unadvertised on the public
   login page.
10. Never `git push --force`. Pull before starting; this branch is worked on by more than
    one agent.
11. Do not call anything "100%" until a real closed-beta group has completed the whole
    flow on real data.

## Product rule: each role can use the app on its own first (owner, 12 Oct 2026)

Every role (athlete, guardian, coach, assistant coach, organizer, venue owner) must be able
to sign up and use the features that are theirs **straight away, alone**, without waiting
for anyone to invite them. An invitation is asked for only at the point where a feature
truly needs another person (a coach adding a real athlete to a roster, a guardian linking
to their own child, a head coach adding an assistant). Never put an invitation, a
tournament registration or another person's approval in front of something one person can
do by themselves. When a feature needs someone else, the page still shows what this person
can do now, and the invitation appears as one clear next step, not as a wall.

One approved exception (owner, 5 Dec 2026, ADR-017): a child **under 11** starts only after a
guardian signs up or confirms for them (PDPA section 20). Everyone 11 and over, and every other role,
keeps the rule above.

Known places that break this rule today (to fix, design agreed first):

- A coach gets a team only by registering it in a tournament (`teams.tournament_id`,
  `create_team_safely`). Team tools (events, news, training plans, coach notes, minutes,
  match plan) are therefore locked until a tournament exists.
- An athlete and a guardian see team features only after a coach's invitation.
- `/match-plan` needs a registered team.

## UX rule: easiest first, like a modern app (owner, 1 Jan 2027)

"Ux ui ต้องเข้าใจง่ายสุด ให้เหมาะกับ app สไลต์โมเดลน่าใช้ นะคับจำไว้เลย 3 บทบาทนี้ ที่เรากำลังสร้างลูกค้าจะได้กลับมาใช้
และอยากจ่าย เงินรายเดือนเรา". It holds for the guardian, the coach and the organizer as it does for the athlete. Before handing
back any page, look at it on a phone-sized screen and check:

- **One thing at a time.** The next step is clear at a glance, with one main button. Ask only what this step needs.
- **Plain words.** Short Thai that a parent or a volunteer coach understands the first time; no system terms.
- **No dead end.** A refusal says what to do next, and does it in the same place where it can.
- **An app, not a form.** ADR-014's glass look, large touch targets, and the main action in reach of the thumb.
- **Worth coming back to, and worth a monthly price.** Each role sees something useful and new to them on opening. It earns the
  return by being useful; never by pressure, hidden terms or streak guilt, least of all on a child.

## Target: nationwide use

The owner's goal is a system all of Thailand can use. Build every change for that, not
only so the code runs or the tests pass. Before proposing or handing back any change,
answer all five:

1. **Data at 100×.** It still works with a hundred times today's rows: lists are
   paginated, nothing is silently capped or truncated, and hot queries have an index.
2. **People at the same moment.** Concurrent or repeated requests leave the data correct:
   no duplicates, no double booking, and a retried request has the same effect as one.
3. **Minors' data at scale.** RLS, rate limits and the PDPA rules hold for hundreds of
   thousands of young athletes, not just for a handful of testers.
4. **No manual step that grows with users.** A task a person must do by hand for each
   athlete, team or venue does not work nationwide; name it and plan how it goes away.
5. **Evidence, not expectation.** Show the numbers or test results that prove 1–4.

A change that fails any of the five is reported as "not ready for nationwide use", with
the reason. It is never reported as done. The gaps already known, and the agreed task
list (T01–T44) that closes them, are in
[`docs/national-readiness.md`](docs/national-readiness.md). Pick work from that list in
phase order and update its status with evidence.

## AI engineering preflight

Before starting any non-trivial change, bug investigation, or decision that depends on
external/current facts, choose and use the relevant installed skill **before** changing
implementation:

- `tdd` — new behaviour or a bug fix: agree the observable seam, write/adjust the
  regression test first where practical, then implement and verify.
- `diagnosing-bugs` — a report that something is broken, failing, slow, or inconsistent:
  reproduce and isolate the cause before proposing a fix. Do not guess-and-patch.
- `research` — architecture, vendor/API, security, legal/PDPA, or other fact-dependent
  decisions: use primary sources and save a cited finding before committing to a design.

The owner asked (18 Oct 2026) that Matt Pocock's skills be used alongside development from
now on. `.claude/settings.json` enables the `mattpocock-skills@mattpocock` plugin
(GitHub `mattpocock/skills`) for every session of this repo. Use, where they fit:

- `grill-me` / `grill-with-docs` — before any design that must be agreed first (the team
  roster rewrite, own teams without a tournament): interview the owner one question at a
  time until the plan has no open gaps.
- `code-review` — on every PR before asking the owner to merge.
- `prototype` — a throwaway page to try a UX change before building it.
- `wizard` — step-by-step scripts for steps only the owner can do (SMTP, dashboards).
- `to-questionnaire` — questions for real beta coaches, guardians or organizers.
- `handoff` — hand work to another agent or session.

The tracker-based skills (`setup-matt-pocock-skills`, `to-spec`, `to-tickets`,
`wayfinder`, `triage`, `implement-spec`) write tracker files: ask the owner before setting
them up; the task list stays in `docs/national-readiness.md` until then.

The agent must state which of these skills it is applying in commentary. A small,
obvious edit may skip them, but must say why. These skills never override the hard rules
above: in particular they do not authorize secret access, production changes, SQL apply,
deployments, emails, or commits without the required user approval.

## Verification before handing work back

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs all four on every push (typecheck
covers the tests too, which `next build` does not), plus
`node --check` on the scripts in `scripts/`, a gitleaks scan of the whole git history and
a production dependency audit that fails on any high/critical advisory without a dated
entry in `security/audit-exceptions.json` ([docs/security-checks.md](docs/security-checks.md)).
Every pull request also runs the browser flows ([.github/workflows/browser.yml](.github/workflows/browser.yml)).
Before opening one, run those that walk the pages you changed: `npm run build:e2e`, then for example
`npm run test:e2e -- coach` ([docs/e2e.md](docs/e2e.md)). A new `scripts/e2e/*-flow.mjs` runs there by itself.
Operational checks:
`npm run verify:production`, `npm run smoke:public`, `npm run security:rls`.

## Current state — 11 August 2026

Working: login (Google OAuth + email OTP), `/welcome` onboarding, Player Card builder,
athlete profile, highlights, Career Passport, Hall of Fame, tournaments, team
registration, slip upload and confirmation, match result recording with rating preview,
XP/Badge triggers, void of a recorded match result, highlight reporting with an admin
moderation queue at `/admin/moderation`, PDPA data deletion from `/profile`.

Not proven yet: nothing has run against real users. No real organizer, tournament,
athlete or match result exists in the database. Closed beta W1 (5 testers) is the next
milestone; see runbook §6.

Pending human action: apply SQL steps 1–16 from runbook §3, create the private `slips`
bucket, set `profiles.role` for organizers/admins, add Google OAuth test users. In
particular `sql/match-result-void-v1.sql` must be applied before the void button works —
the API returns HTTP 503 with instructions until then — and
`sql/guardian-consent-enforcement-v1.sql` before relying on the consent rule server-side.

Known manual seams, by design for now:

- `player_ranks` rows: until `sql/61-first-match-rank-v1.sql` is applied, an admin creates
  them at `/admin/create`. After it, an athlete's first verified match creates the row (only
  for a public profile, because a rank row is public); PAC/SHO/PAS/DRI/DEF stay NULL (not
  assessed) until a coach or admin assesses them, and the UI shows them as a dash.
- Team rosters are `team_members` rows (invitation or join request, then accepted); the
  athlete list in `/dashboard/results` is the accepted roster of the chosen tournament's
  teams. The old free-text `teams.members` is cleared by sql/83 (ADR-011). A child without
  their own account is ADR-011 phase 2, not built yet.
- Removing an auth account: the app holds no service role key on purpose, so
  `delete_my_athlete_data()` erases the athlete's data and files a request in
  `account_deletion_requests` for an admin to close at `/admin/deletions`. Since sql/119 (owner,
  3 Dec 2026, T68) closing it also removes the sign-in account in the database, or locks it and
  strips its name and email when others' records point to it; no step by hand in Supabase. Do not
  add a service role key to the app without the owner deciding it.
- Only one competition window is active at a time. `lib/season.ts` is the single source:
  `ACTIVE_SPORT`, from `NEXT_PUBLIC_ACTIVE_SPORT` (default `football`), and `ACTIVE_SEASON`, the
  year written in that file and nowhere else, not even in Vercel. Never write those
  literals into a query again — import from `lib/season.ts`. The sport picker in
  `/welcome` is a user choice and keeps its own list.

## Next tasks, in order

Before expanding past 5 testers: real team roster linking members to accounts (done:
ADR-011 phase 1, sql/83 on both projects); in-app notifications for athletes and guardians
(sql/86, runbook row 86).

Before public launch: RLS tests with real JWTs; load and rate-limit testing; Google OAuth
published and a custom SMTP sender configured in Supabase Auth so email OTP is not
throttled.

**Do not start the team roster rewrite without agreeing the design first.** It changes
registration, results and RLS at once.
