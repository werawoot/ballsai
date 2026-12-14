# DOENSAI training journal review handoff — 14 Dec 2026

Claude, read AGENTS.md first. Review the training-journal PR against main (base 523a76b, includes PR #225). Report findings by severity with file, line, reproduction and recommended fix. Include CI status and a release recommendation. This is review only. Do not merge, deploy, run remote SQL, print credentials or open .env.local.

## Review before release

- Walk through / → /training/try in Thai and English on narrow phones. Check the guest menu, age, goal, default and selected levels, drill demo, pause, skip, finish early and retry. Test the signed-in /training/[programId]/session separately. Confirm the under-11 guardian policy with the owner before promotion.
- lib/training/plan.ts scales work seconds only. Age multipliers are 0.70, 0.85, 0.95 and 1.00. Missing age uses the lowest. Level multipliers are 0.60, 0.80 and 1.00. Get coach feedback on these provisional settings, repetitions, rests and age suitability. Check that adult users understand the shared youth catalogue.
- Compare /today, /profile, /progress and wrapped with timed, zero and null records. Confirm estimates are labelled. Check weekly caps, multiple plans, a changed schedule, month boundaries and histories over 1,000 rows. Active check-in reads in lib/training/data.ts still lack pagination. Check the guest timer when a tab is backgrounded.
- Check PNG export (1080×1920 and 1080×1080), native share and clipboard cancellation. No identity, weight or waist should be shared. Use test accounts only.
- Review SQL124 and app/progress/MeasurementJournal.tsx together. The UI shows 30 days but storage persists beyond that. Verify erasure for older entries and locked accounts, consent, profile age changes and RLS. Verify safe handling before SQL124 exists: the journal can currently show a generic error. Resolve release blockers before recommending a merge.

## Evidence and limits

Node 22, npm run lint (three existing navigation warnings), npm run typecheck, npm test (2,503 passing), npm run build with CI placeholders. Browser checks used local Chromium and simulated data. SQL124 exercised in local PGlite with stub identity and age. No live Supabase, device share, coach approval or national-scale verification claimed. Recheck the PR head and preview.

## Owner-controlled rollout

1. Merge into main immediately deploys. Wait for explicit owner instruction naming this PR number. Do not enable auto-merge. Review approval alone does not authorize release.
2. Only after merge, confirm Staging ref vorpnkedpscsqhnrssrl. Follow docs/closed-beta-runbook.md rows 123 and 124. Verify actual schema first. For pending SQL123 run sql/123-session-record-precheck.sql, sql/123-session-record-v1.sql and sql/123-session-record-postcheck.sql in order. Verify unchanged row counts, constraints and permissions.
3. For SQL124 verify SQL58 age function and table absence first. Apply sql/124-private-measurements-v1.sql on Staging only. Verify adult insert, same-day update, reload, chart and deletion. Test anonymous, minor, unknown age and unrelated adult access, including direct writes. Record results in the runbook. Stop on unexpected results.
4. Production ref hivedzrwrrcnjrlirhtv requires separate exact owner approvals “อนุมัติ SQL123 Production” and “อนุมัติ SQL124 Production”. Never treat this document as approval. Verify backups and repeat checks per migration. On failure stop, preserve records and report. Do not drop columns or tables as an automatic rollback.
