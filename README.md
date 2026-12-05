# Intermediate Court Queue — V1.24: Full-Screen Admin Maintenance Mode

**Base:** V1.23, after all earlier migrations. This is a delta/update-only ZIP.

## What's new

- Signed-in admins can **Pause Queue** or **Resume Queue** using the top-right shortcut or **Admin Controls → Queue maintenance**. The kiosk also has an admin-only Pause/Resume control.
- Pausing immediately sets `queue_settings.maintenance_paused` in Supabase. Both pages show a **FULL-SCREEN RED** "ADMIN WORK IN PROGRESS" message on phones, tablets, and desktop screens, covering the roster and Next/Previous buttons.
- The screen includes **Admin sign in / Manage queue**. Approved admins can temporarily dismiss the overlay *on their own device* to correct players, teams, court assignments, etc. A sticky red maintenance banner remains visible to admins. Visitors **cannot dismiss** the full-screen overlay. Resuming removes both overlay and admin banner for everyone after refresh.
- While paused, database triggers prohibit **visitor** inserts/updates/deletes of players, substitutes, teams, courts, and completed History—even from outdated open browser tabs or PIN-protected queue functions. Direct public updates to queue settings are also blocked. Verified admins can still make corrections.
- The pause does **not** reset the current queue, delete players, modify the four-digit PIN, or erase History. An accidental browser reload does **not** resume the session. Pause status is stored in Supabase.
- Only the shared stylesheet is changed (`styles.css`). `kiosk.css` and `config.js` are unchanged.

## Installation (IMPORTANT ORDER)

1. **Back up your Supabase database.** Ensure V1.23 and its earlier migrations are installed.
2. In **Supabase → SQL Editor**, execute the entire contents of `supabase/v1.24_maintenance_pause.txt` **before** updating the website. Installing the migration leaves the current queue **UNPAUSED** and does not change rosters, History, or PIN.
3. Upload the **five changed files** in `github-pages/` to the **root** of your GitHub repository `farikolninja97/vb-signup`:
   `app.js`, `index.html`, `styles.css`, `kiosk.js`, `kiosk.html`.
4. **Preserve** your existing `config.js` and `kiosk.css`; neither is included in this ZIP.
5. Refresh the homepage and kiosk (hard-refresh as needed) and confirm footer version **V1.24**.
6. Log in as admin → click **Pause Queue**. Check the full-screen red message on another phone and the kiosk. Try signing up from a separate visitor device: it should fail while paused. Test admin sign-in using the overlay; then click **Resume Queue** as admin to restore visitor access.

## Operational notes

- **Paused is not End Day:** Pause freezes visitor modifications without permanently closing that day's registration. When resumed, the prior registration-closed state remains as it was.
- Public pages listen for the existing real-time queue updates and have a **60-second refresh fallback**. Supabase blocks visitor writes as soon as the pause transaction commits even if their page has not refreshed yet.
- Kiosk Admin sign-in remains through Supabase Auth; knowing the shared 4-digit **queue PIN alone cannot bypass** maintenance mode.
- During a long maintenance pause, automated cleanup jobs that use non-admin credentials may be deferred until after resume.
- Pause is enforced for visitor writes to queue/roster/court/history tables and queue settings. Admin login/settings unrelated to lineup data remain usable.

## Verification scope

- JavaScript syntax checks on main and kiosk scripts, DOM control-ID/handler checks, and ZIP integrity checks.
- Full-screen overlay CSS measured in isolated Chromium renders at **390×844, 844×390, and 1280×800** on both pages, including iPhone-sized portrait and landscape.
- **Not run against your live Supabase database.** Execute the migration and check an actual guest-device signup, Next/Previous PIN restriction, admin bypass and Resume Day in a test environment before event use.
