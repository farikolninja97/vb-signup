# Intermediate Court Queue V1.23 — Registration group cleanup and team numbering fix

**Base: V1.22.** Update-only package. Do not overwrite your configured `config.js`.

## Fix 1: Duplicate admin messages in the live lineup

When three players register in one batch from one browser, V1.22 shows both
"Registered together" and "Multiple signups from one browser" for the same
three names. V1.23 hides the second box when every player was in the SAME
submission. If a browser really submits two or more separate registrations,
admins still see the useful "Separate signups from one browser" box.
This is display-only and does not remove, merge, or block players.

## Fix 2: Team numbering after Reset Day

The PIN-protected Next Team function previously calculated the next numbered
team using the maximum across retained 30-day History. Example: old History
contained Team 47, so today's Team 12 could generate Team 48. V1.23 changes
that calculation to use ONLY the number of completed queue advances in the
CURRENT session, starting replacement labels at Team 13, then 14, 15, etc.
It will skip a conflicting manually added number rather than duplicate it.

The migration also attempts a safe, limited repair of already-existing
current-session auto-created replacement labels, using the existing
completed_teams replacement_team_id link. It **only renames** current waiting
replacement teams with numeric names beyond 12 when the desired label is not
already assigned. Players, IDs, queue order, History, PIN, and substitute
rules remain untouched. Conflicting or manually named teams are skipped.

## Install (order matters)

1. Back up your Supabase project before a new SQL migration.
2. Supabase -> SQL Editor: run `supabase/v1.23_team_numbering_fix.txt`.
   This updates the internal Next Team routine and safely renames eligible
   replacement teams; it does NOT advance the queue or reset the day.
   If you see an exception about an unexpected existing implementation,
   DO NOT force it: stop and share the error for a customized migration.
3. GitHub: upload ONLY `github-pages/app.js`, `github-pages/index.html`,
   and `github-pages/kiosk.html` to the repository root.
4. Keep all other files, including `config.js`, `styles.css`, `kiosk.js`,
   and `kiosk.css`, untouched.
5. Refresh both pages, confirm the footer says V1.23.
6. Test in a non-production Supabase clone: submit three names together
   (one group box), submit another name from the same browser separately
   (second box appears), reset the day, call Team 1, verify a new Team 13,
   advance again to verify Team 14, and Previous restores the last team.

## Verification scope

This package is syntax-reviewed and has offline JS test cases.
No SQL was run against your live Supabase database, and no active team was
advanced or reset to test. The migration deliberately refuses an unexpected
Next Team function body rather than overwriting it and risking History/Undo.
