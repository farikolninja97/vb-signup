# Intermediate Court Queue — V1.29

## Changes
- Group signup text fields have unique IDs and names, explicit text input mode, and disabled autocorrection.
- Name cleanup happens after native keyboard input and composition; no cancellation of beforeinput events. Existing A–Z-only first-name and last-initial restrictions remain.
- Improved mobile form layout and keyboard focus. Removed a redundant modal keyboard trap.
- Different known last initials do not require duplicate approval, even for identical first names. Similar first names with the same initial may still require approval. Exact duplicate registrations remain blocked.
- V1.28 ownership receipts, group capacity checks, and V1.27 substitute tracking are preserved.
- Website and kiosk footer updated to V1.29.

## Installation
1. Start from V1.28 with all prior Supabase migrations installed.
2. Run supabase/v1.29_duplicate_last_initial.txt in Supabase SQL Editor and confirm success.
3. Upload only the files in github-pages/ to the repository root. Keep config.js and other unchanged files.
4. Reload both website and kiosk and verify V1.29.
5. On a phone, add two or more players, enter their names and initials, tap between fields, remove a middle player, add another, and verify group registration or duplicate review works. Test paste and accent cleanup, and check capacity limits.

## Verification scope
- Built directly from the supplied V1.28 repository ZIP (commit aec1b666d60462b1b86c0430d3cb8962ff52f729).
- JavaScript syntax check passed.
- Local Chromium tests passed at 320×640, 390×844, 768×1024 and 1280×800. Tested adding multiple players, typing first names and initials, removing and re-adding a row, sanitizing pasted names, distinct field IDs, and submission of the correct group names using a mock Supabase client.
- The SQL migration contains transactional self-tests; it has not been run on the live database. The original reported typing failure was not independently reproduced, and live iPhone Safari and database tests remain necessary.
- Existing pending requests are not automatically approved. No automatic GitHub pushes or database changes were made.
