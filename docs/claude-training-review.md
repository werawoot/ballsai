# DOENSAI training review handoff, 14 December 2026

Read AGENTS.md first. Review training-journal against main (includes #225). Report severity, reproduction and a release recommendation. Keep this a draft. No merge, deployment, remote SQL or credential access.

## Changes after review

- The private measurement journal and SQL124 are outside this release. Training duration and drill doses follow the original programme. Age and ability multipliers remain deferred pending coach review.
- Check timed, zero and null check-ins on /today, /profile, /progress and wrapped. The weekly meter counts completed sessions. Minutes use measured seconds where available and estimates otherwise. Check partial sessions and the weekly cap. Test more than 1,000 records and the fallback before SQL123.
- Check the 30-day calendar across month boundaries, Thai and English weekday alignment and the narrowest screen. Verify the guest sign-in path and confirm the hidden navigation during questions and training with the owner.
- Test square and portrait PNG download, cancellation and native share on a real iPhone. Check that the image contains no identity or health data. Check font loading and layout shifts on a slow phone. Local font packages avoid a Google Fonts connection at build time.
- Run lint, typecheck, tests and build. Use docs/e2e.md with mock data for the athlete flow. Do not use real accounts.

## Release gates

SQL123 belongs to the already merged #225. Verify precheck, migration and postcheck on Staging and record the result in row 123 before seeking separate Production SQL approval. Until applied, timed seconds and effort cannot be persisted. Confirm menu choices, under-11 policy and partial-session streak rules with the owner. No merge without a separate numbered owner instruction.
