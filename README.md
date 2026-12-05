# Intermediate Court Queue — V1.21

This is a **delta/update-only ZIP** built from V1.20. The website is not modified on GitHub until you upload the files.

## Changes

1. **Reset Day restores the shared court-control PIN to `1111`.** This happens ONLY when an approved admin confirms **Reset — Remove Everyone**. It resets the PIN lockout and restores normal sub restrictions. Reset still preserves the last 30 days of History, your admin accounts, and the site's selected holiday theme. **Running the migration alone will NOT change the current PIN or remove any players.**
2. **Admin checkbox: Disable subbing restrictions.** It is off by default. When enabled, the first-in-line team may accept eligible names from anywhere in the queue **or people without a team**. Restrictions that still apply: team capacity, no duplicate names, profanity filtering, blocked browser/name rules, End Day closure, no double signups on the first team, and private token checks when using an existing team signup. The backend enforces the setting. The checkbox returns to OFF on Reset Day.
3. **Admin controls beside the players in Live Team Lineup:** each regular player gets a team dropdown, **Move**, and **Remove**. Substitute entries get **Remove sub**. Public viewers never see these admin controls. Moves verify capacity transactionally in Supabase.
4. **Manage Players** in Admin Controls also uses a team dropdown—no numbered text prompt.
5. **Move Team** controls have moved out of Manage Teams and into every waiting team card in the live lineup. Admins get a court dropdown plus **Move Court**, **↑ Earlier**, and **↓ Later** queue buttons. Normal visitors see only the lineup. The app remains one global first-in-line queue; assigning a court changes the court label, and Earlier/Later adjusts queue order.
6. Main page and Kiosk footer: **V1.21**. Kiosk functionality and PIN flow are otherwise unchanged.

## Install in order

1. **Back up your Supabase project first.**
2. Supabase **SQL Editor → New query**: open `supabase/v1.21_supabase_changes.txt`, copy all text, paste, and run. The final SELECT should return five `true` results.
3. Upload only the changed files from `github-pages/` to the same paths in your repository: `index.html`, `app.js`, `styles.css`, and `kiosk.html`.
4. **Do not overwrite `config.js`.** Do not rerun `schema.sql` or earlier migrations.
5. Refresh the home page and kiosk. Verify **V1.21** at the bottom. Open Admin and try moving a temporary player between two teams with open space.

## Recommended manual tests after deployment

- **Admin / public:** Signed-out users must see no player/team management controls and be unable to invoke admin RPCs directly. An approved admin should see dropdowns in the live lineup.
- **Move regular player:** Move an active test signup from Team 1 to Team 2, then back; the name and ownership of the signup should be preserved. Try moving into a full team: the operation must fail without changing the player.
- **Remove player:** Remove a test signup from the live lineup, confirm the count updates. Test **Remove sub** separately.
- **Move team:** Change a team's court using the dropdown; use Earlier/Later to reorder it, and confirm the first-in-line view and kiosk update. Previous still restores the prior roster as before.
- **Sub restrictions toggle:** When unchecked, try subbing from the next team (should be rejected after opening four teams); when checked, allow a registered player from any *other* team or a new name. Full teams, blocked names/devices, or closed days should still reject signups.
- **Reset day:** Only when ready to wipe active signups, confirm Reset. Then try Next/Previous as a non-admin using PIN `1111`. Check normal sub rules have returned and History is still present. Admin can change PIN afterward.

## Safety and limitations

- `1111` is a **very easy-to-guess default PIN**. You requested it after resets. Change it under Admin Controls if you want to reduce unauthorized queue advances.
- Player removal is destructive to the active signup. The website asks for confirmation, and History remains preserved once a team has been called.
- The SQL is **not executed** against your private Supabase here. JavaScript syntax, HTML IDs, correct version labels, and ZIP integrity were checked; the live database workflow must be verified after installation.
- **No schema rewrite or data deletion occurs when running the migration.** The Reset button itself still intentionally clears active signups.
