# Intermediate Court Queue — V1.22

**Update-only ZIP** built from V1.21. Upload only changed files. Your existing `config.js` must NOT be replaced.

## Improvements

1. **Clear substitute highlights** in the live lineup and kiosk: substitute names and cards have an amber background and visible SUB badge, including the upcoming and last-called kiosk rosters. The team queue and substitute eligibility rules are unchanged.
2. **Admin-only duplicate name asterisks:** the live lineup marks a name with `*` if its spelling resembles a different name found in today's signups or archived teams. Hover or focus the mark for a suggested comparison. These are tentative hints, not proof, and are not shown to non-admin visitors or used to block someone. Existing Players Today flags remain unchanged.
3. **Admin-only multiple-player registration groups:** the live lineup's Manage Players area shows each group of 2+ names registered together in one database transaction, with the names and (when the existing Show Browser Codes toggle is enabled) a short browser code. The admin view also summarizes multiple active names using the same browser, even across separate submissions. Members of a group have a `Group of N` badge. **The app does not know who operated the browser.** One shared browser can be used by several people, and these summaries only include *currently active player signups*. Older registrations with no device tracking cannot be grouped.
4. Footers and asset version labels updated to **V1.22** in both homepage and kiosk.

## Installation

1. Back up your Supabase project (recommended).
2. Supabase → SQL Editor: run **`supabase/v1.22_supabase_changes.txt`**. It adds an admin-only, read-only function and does not alter registrations, history, or PIN settings.
3. Replace these FOUR repository files with those in **`github-pages/`**: `index.html`, `app.js`, `styles.css`, `kiosk.html`.
4. Leave `config.js`, `kiosk.js`, and `kiosk.css` unchanged. Kiosk substitute highlighting uses modern CSS selectors inside `kiosk.html`; existing SUB badges remain visible in older browsers. Hard refresh the homepage and kiosk, and confirm **V1.22** at the bottom.
5. Log in as admin, visit Live Team Lineup. Test with two names registered together and similarly spelled names (for example `José` / `Jose`) in a temporary event.

## Limitations / safety

- The grouping lookup is available only to approved admins in Supabase Auth, and does not return raw device identifiers or registration tokens.
- Grouping uses the existing `vb_registration_devices` transaction timestamp: multiple names inserted from one device in the same transaction are considered one submission. Separate submissions from the same browser are not automatically combined.
- Browser identifiers cannot establish the human registrant's identity. The current signup form does not verify who typed a group of names.
- The SQL migration and browser behavior have NOT been run against your live Supabase project. Do a manual test after installation.
- No settings, players, teams, public signup permission, queue logic, or previous code are intentionally changed.
