# Intermediate Court Queue — V1.43 (Mobile Admin button fix)

- Keep Wi-Fi, Kiosk and Admin visible in the first mobile navigation row. Pause/Resume Queue and Approvals flow below when shown. No additional controls or menus. Desktop controls remain top-right, in their own row.
- Install after V1.42 by replacing `index.html`, `kiosk.html`, `styles.css` and `README.md` in the GitHub Pages root. CSS cache version and both footers are V1.43. Existing app.js, kiosk.js, config.js, database and Edge Function are unchanged. No SQL required.
- Isolated Chromium header layout checks passed for 16 viewport sizes × 5 theme states × 4 admin visibility states (320 checks); the old clipping reproduced at 375px. External assets and scripts were excluded. Physical iPhone Safari/Android Chrome and live functional testing are still required.

---

# Intermediate Court Queue — V1.41 (Self-service protections)

- Pending approvals expire automatically when their target team is called or deleted. The request history remains; pending names become available immediately. The receipt shows that another team can be selected. Previous does not revive expired requests. A temporarily full team does not expire a request.
- My Signups has an opt-out per waiting player: **Allow other players to add me as a substitute**. Defaults to on for new/existing players. Only the original claim holder can change it. When off, other devices cannot nominate that player, but the original device can still volunteer them with a separate new sub token. Existing sub spots stay until withdrawn by either authorized device. Settings last for the active registration, not a future signup.
- Existing V1.40 dual-device withdrawal, restrictions, bell, timing, Watch and admin controls are unchanged.
- Install from V1.40: run `supabase/v1.41_self_service_protections.txt`, then upload the five files in `github-pages/`. Preserve config.js and all other files. Both footers show V1.41. See setup/INSTALL.md.
- Local source/syntax checks only; live PostgreSQL and multi-device verification required.

---

# Intermediate Court Queue — V1.40 (Dual-device substitute withdrawal)

- Both the device holding the new substitute claim and the device holding the linked original player's private signup claim can withdraw the substitute. The buttons appear in the live lineup and My Signups. The original regular signup stays intact; no tokens are copied or shared. An unrelated device cannot remove the sub spot.
- The original-player path validates the exact linked player ID and private token in Supabase, permits only a waiting substitute, locks against queue rotation, and respects maintenance. Existing `leave_my_sub` and `leave_my_team` are unchanged. Registration closure does not prevent withdrawing an existing waiting linked sub. Existing retained-sub history/labels are unchanged.
- Upgrade from V1.38 Next Team Bell or V1.39: run the cumulative `supabase/v1.40_dual_device_sub_withdrawal.txt`, then upload the four files in `github-pages/`. No Edge Function, shortcut, config or styling changes. Both footers show V1.40. See setup/INSTALL.md for live tests. Local tests mock the frontend and database calls; live SQL behavior remains to be verified.

---

# Intermediate Court Queue — V1.39 (Cross-device substitutes)

- Select an eligible player from the shared roster, even if another device registered them. No original signup token is shared. The device submitting the substitute receives a new private Leave Sub Spot token; the original team signup is unchanged and remains under its original device's control.
- Existing first-four-teams and admin override exceptions, normal queue-distance rule, capacity, pending-name checks, registration closure, maintenance, hard browser bans, and soft approval exemption for substitutes are retained. The server validates the roster ID/name pair. Duplicate active substitute spots are rejected by name or source ID.
- The public receipt RPC locks the queue settings before checking the chosen first team, preventing a concurrent Next from redirecting the submission. Lower-level legacy functions are private so visitors cannot bypass the current public signup checks. Very old cached clients using those direct RPCs must refresh.
- Upgrade from V1.38: run `supabase/v1.39_cross_device_substitutes.txt` first. Then upload only the four files in `github-pages/` to the root, replacing their older copies. Keep config.js, styles.css, kiosk.js, next-bell.js, queue-timing.js, Edge Function and Watch shortcuts unchanged. Both footers show V1.39. See setup/INSTALL.md for the two-device test plan.
- Anyone can nominate an eligible player; this is intentionally not identity verification. Only nominate a player who agrees to substitute. Local syntax and eligibility tests were run; live Supabase and physical-device testing remain required.

---

# Intermediate Court Queue — V1.38 (Next Team Bell)

- A separate bell beside Next Team on homepage and kiosk requests an admin notification through the existing Apple Watch Pushover setup; it never advances the queue or asks for a PIN.
- One server-enforced 30-second cooldown covers every visitor, browser, admin and kiosk. The countdown is shared via the existing realtime invalidation channel and backup refresh. Refreshing or switching devices cannot bypass it.
- Admin Controls → Apple Watch & Pushover → **Disable next-team bell for everyone** saves immediately. The bell stays visible, grey and non-clickable when disabled. Approval notifications are independent. The setting persists across sessions. Bell starts enabled on the first install.
- Hover tooltip: “This will notify an admin to go to the next team.” No new shortcut or keys needed. Bell requests expire after 20 seconds if not claimed, and are not retried, to avoid stale alerts.
- Upgrade from the accepted V1.37 Mobile Fit release: run `supabase/v1.38_next_team_bell.txt`, deploy the included `vb-watch/index.ts`, then upload the seven files in `github-pages/` to the repo root. Keep `config.js`, `queue-timing.js`, `kiosk.css`, secrets and existing shortcuts unchanged. See `setup/INSTALL.md` for tests.
- A public success message means the request was queued, not confirmed delivery. The existing worker health panel remains for approval/test notifications. Live SQL execution and actual Watch delivery still require verification.

---

# Intermediate Court Queue — V1.37 (responsive revised draft)

- Preserves the existing red signup-restriction warning, strict signup rules, explicit admin approval requirement and direction to speak with an admin for removal. No change to restriction triggers or approval policy.
- When the server returns a browser restriction, the signup dialog temporarily hides the entry fields (without deleting their contents) and shows the compact warning, rules and two action buttons. Edit names restores the form; closing clears the review prompt, not the entered names. Ordinary duplicate-name review remains inline. The keyboard is blurred when the restriction appears. Duplicate-match details are available through an optional expandable summary.
- Responsive portrait and two-column short-landscape layouts retain 44px action targets. Scroll remains a fallback for extreme screen sizes, enlarged text, or expanded duplicate details; nothing is clipped intentionally.
- Upgrade from V1.36: upload all five files in `github-pages/` to the root. Homepage and kiosk retain V1.37. `styles.css` is now included; keep existing config and other files. No SQL, Edge Function or Apple Shortcut changes.
- Local Chromium layout verification used actual HTML/CSS with a simulated restricted response, both with and without collapsed duplicate details: 320×480, 320×568, 375×667, 390×664, 390×844, 360×640, 412×732, 430×932, 667×375, 568×320, 844×390, 1280×720 and 1440×900. No modal vertical/horizontal scrolling at those sizes with default text scaling. This is viewport emulation, not testing on physical iOS/Android hardware or live Supabase. Test Safari/Chrome on real devices, including keyboard dismissal, approval submission and Edit names. No live deployment performed.

---

## Previous release reference

# Intermediate Court Queue — V1.36

## Two-court Smart Queue (requested scope)
- Two physical courts share the existing FIFO queue; Next sends the first waiting team to whichever court is available. No court choice, assignment, timer, score entry, readiness confirmation, early notification, or extra admin action is introduced. The existing database court configuration and rotation rules are untouched.
- Homepage and kiosk show approximate waits, current-session teams called, and an estimated per-court game cycle. The existing `completed_teams.completed_at` timestamps represent team calls, not actual game-end times. Both screens use the same two-court estimator. The first two teams are modeled as opening slots; subsequent call timing estimates court availability. The model does not identify the actual court or assume strict alternation. It uses a 15-minute initial estimate until three plausible two-call spans are available, then the median of up to nine recent spans (4–45 minutes). Paired calls seconds apart are not interpreted as seconds-long games. Estimates are suppressed during pause, stale data and extended inactivity. A long gap between the last two calls also suppresses forecasts until another call. A local 15-second refresh updates text only; existing realtime and 60-second backup are preserved.
- The actual number of teams called is shown; the estimated game cycle is not a measured duration or a count of completed games. No court-specific game duration, score or occupancy is knowable from the available data. Queue history corrections via Previous are reflected on refresh to the extent the existing database removes/replaces the call record. Live undo behavior should be checked after installation.
- Incomplete waiting teams show open spots, counting players and subs exactly as the existing queue does. The next-team green border remains; other incomplete teams have an amber accent. Kiosk shows the same open-spot indicators. Queue ordering, priority, registration, approval and Pushover are unchanged.

## Upgrade from V1.35
1. Upload every file in `github-pages/` to the repository root, including the new `queue-timing.js`. Do not overwrite `config.js` or `kiosk.css`. No new Supabase SQL or Edge Function changes.
2. Refresh homepage and kiosk; both should display V1.36. Existing Apple Watch shortcuts require no modification.
3. Test with two quick opening calls, followed by calls at staggered times from website/kiosk/Watch; check that estimates and team counts update. Use Previous and verify the corrected history/count, then Next again. Verify amber open spots with players/subs and that paused status suppresses estimates. Verify after a new session the count resets and the starting estimate returns. Check actual mobile/kiosk layout.

## Validation
Shared model unit tests and JavaScript syntax checks executed locally; live Supabase, physical courts, browser layout and Apple Watch were not tested in this environment. No repository push or live changes performed. The build uses the prior V1.35 release files, not a fresh remote checkout.

---

## Previous release reference

# Intermediate Court Queue — V1.35

## Changes (requested items 4, 5 and 6 only)
- Website and kiosk send the queue revision, session, next-team ID and last-called history ID captured when the user presses Next/Previous. The server checks the snapshot under the existing shared Watch rotation lock. Stale requests are refused without moving a team. A PIN dialog keeps the original snapshot even if realtime refresh changes the lineup. Refresh and intentionally press again to continue. The Watch prepare/confirm snapshot now includes the rotation revision, including after an undo. Replayed completed Watch confirmations retain their existing saved result.
- Admin → Apple Watch & Pushover now shows observed worker connection/HTTP status, last health check, whether Pushover environment keys are present, last accepted delivery, failed sends since V1.35, pending and unnotified approval groups, retry time and latest test status. Credential presence is not credential validation; a successful test is needed. A periodic heartbeat checks the worker about every five minutes, even when alerts are disabled. Actual delivery errors use increasing retry delays (1, 2, 4, up to 5 minutes) while due. A failed endpoint is throttled separately. Existing scheduler/lease logic limits overlapping requests. Exact-once delivery is not guaranteed if Pushover accepts a message and the acknowledgement is lost.
- Integrates the previously supplied Next Roster SQL into the official status RPC. Existing Apple Shortcuts and private device keys remain compatible. No new shortcut, queue signup feature, or unrelated redesign is included. Footer/cache version is V1.35 on homepage and kiosk.

## Upgrade from V1.34
1. Back up Supabase and install outside play hours. Run `supabase/v1.35_queue_and_watch_reliability.txt` in SQL Editor. The migration is transactional and will stop if the expected legacy rotation RPC signature/security mode differs. Do not proceed after an error.
2. Redeploy the existing `vb-watch` Edge Function with the included `index.ts`. Keep JWT gateway verification disabled for this function only. Keep all existing secrets.
3. Upload the six files in `github-pages/` to your existing repository root. Do not overwrite `config.js` or `kiosk.css`. Hard-refresh all homepage and kiosk devices. V1.33/V1.34's old wrapper is no longer executable by browser users; cached older rotation controls must reload. Direct legacy RPC calls and unrelated admin queue edits do not receive the new snapshot guard.
4. Test the website, kiosk, notification and existing shortcuts using `setup/INSTALL.md`. No new shortcuts or worker keys required.

## Validation
JavaScript syntax and strict TypeScript checks passed. Local mocked execution of actual website and kiosk functions passed frozen PIN snapshot and stale-action error checks. Actual Edge code passed mocked authentication, idle probe, accepted delivery, rate-limit, missing-credentials and roster-response checks. SQL reviewed but not executed against PostgreSQL/Supabase in this environment; live permissions, concurrency, scheduler and Pushover acceptance must be tested after deployment. No repository push or live database changes performed.

---

## Previous release reference

# Intermediate Court Queue — V1.34: Apple Watch & Pushover integration

## What's new
- Admin Controls → Apple Watch & Pushover: enable/disable alerts, set repeat intervals (1/2/5/10 minutes), send a test, see last delivery status, generate and revoke private device keys.
- New pending approval requests wake an asynchronous Supabase Edge Function; a once-per-minute Cron fallback handles reminders and retries. Alerts contain request/player counts, not names. Reminders stop once there are no live pending requests (a message already in flight can still arrive). Default: notifications off until enabled, reminders on at 2 minutes. No registration depends on Pushover availability.
- Apple Shortcuts remote API: status (last called team, up to 3 waiting teams, pending requests), Next Team, Previous Team, reject, approve all and approve a selected subset. Each write requires a separate confirmation, valid 2 minutes. Repeated confirmation of a completed action returns its stored outcome. Remote keys are random, hashed at rest, valid for 90 days, and revocable. Every request checks the original owner's admin membership. Secrets stay in Supabase, not Pages.
- Partial approval preserves V1.33 behavior: selected members join atomically if eligible; unselected members are declined. Existing browser bans, pending duplicate protection and substitute behavior are preserved. Website/kiosk rotation and Watch rotation share a lock; the existing queue RPC remains the authority.
- Pushover deep link opens the approval popup for a logged-in admin after the rules gate. Homepage and kiosk show V1.34.

## Installation (from V1.33)
1. Back up your database. Run `supabase/v1.34_watch_integration.txt`, then `supabase/02_configure_worker.txt` in the Supabase SQL Editor. Copy the generated worker secret privately to Edge Functions Secrets as `VB_WATCH_WORKER_KEY`; also set `PUSHOVER_USER_KEY` and `PUSHOVER_APP_TOKEN`.
2. Deploy `supabase/functions/vb-watch/index.ts` as the `vb-watch` Edge Function. Disable the gateway JWT check **only for this function**, because it has its own worker and device-key authentication. For CLI users, merge the supplied config section rather than overwriting the entire configuration.
3. Upload only the five files under `github-pages/` to the repository root. Keep existing config.js, kiosk.js and kiosk.css. Refresh Pages and kiosk.
4. Follow the detailed `setup/INSTALL.md` and `setup/APPLE-SHORTCUTS.md` in the ZIP. Test notifications, enable alerts, create a device key, and manually create/test the Shortcuts on iPhone and Watch. No signed shortcut or native Watch app is included; Pushover is only the notification layer.

## Validation and limits
- Actual V1.34 JS syntax checked; seven viewport sizes passed signup layout/input/group tests, and mocked V1.33 cancellation/partial receipts/approval popup/PIN routing regressions passed.
- Mock browser checks passed notification settings, queued test, key generation/show/clear and revocation. Edge Function passed strict TypeScript checks and mocked HTTP assertions for separate worker/device authentication, validation, four remote actions, test and normal delivery, and failure handling.
- SQL source reviewed but not executed against PostgreSQL/Supabase; no live Pushover call or Apple Watch command tested. Test all deployment steps and the two-minute confirmation/replay/expiry/capacity/revocation cases before using at an event. Reminder timing is approximate; API acceptance is not Watch delivery. Legacy clients/direct RPCs are not fully covered by the new rotation lock. No native Watch-face count or Pushover custom action buttons. No GitHub push and no live database modifications.

---

## Previous release reference

# Intermediate Court Queue — V1.33: Approval workflow and pending-name protection

## Changes
- An admin-only **Approvals** button in the main header displays the pending count and pulses while requests await review (static highlight for reduced-motion users). Opens a dedicated popup with requests, reasons, live team occupancy and browser restriction actions. Refreshes during normal live updates and every 15 seconds while the page is visible.
- Select individual members of a group and approve only those selected. Unselected names are declined and released; they may request again. Selected players must still fit their originally requested waiting team; no partial roster write if server validation fails. Full teams or teams already called cannot be approved; cancel/reject and submit for another team. Moving requests to other teams is not included.
- Pending regular-team names are included in duplicate detection across browsers. Exact normalized matches are blocked, similar names with the same last initial trigger approval, different last initials follow V1.29 rules. Pending names do not reserve team capacity. Cancelled, rejected, expired and unselected names are released. Existing pending duplicates created before this migration are not automatically removed; the first valid approval wins, and later active duplicates are blocked.
- Expired requests are cleaned before new requests and admin review. Requests older than 24 hours or from old sessions no longer count toward the pending limit. A requester can cancel their own pending request in My Signups using the private receipt. Cancellation cannot remove already approved signups.
- Approval, partial approval, rejection and expiration show an in-page notification, with browser notifications where permitted/supported. This is not push delivery while the website is closed; decisions appear on reopening. The original receipt maps approved members to their own leave tokens.
- Substitute signups no longer require soft-ban approval. Existing hard bans, ownership, capacity, queue eligibility, and name checks still apply. An unregistered substitute cannot claim an exact pending regular-team name. Existing pending substitute requests expire during migration; players must retry under the new rules.
- Both homepage and kiosk route rotation through an authenticated server check. Signed-in authorized admins pass no PIN to the legacy rotation function, even if the UI supplied a wrong PIN; public users continue to use the existing PIN checking/rate-limit path. Does not reset existing counters or grant non-admin bypass.
- V1.32 name alignment and all preceding ordinary signup behavior remain.

## Install from V1.32
1. Back up your Supabase database. Ensure V1.28, V1.29 and V1.30 SQL migrations were applied. Pause queue during the update.
2. Run the entire `supabase/v1.33_approval_workflow.txt` in Supabase SQL Editor. Confirm success before deploying the website.
3. Upload the six files in `github-pages/` to the repository root. Do not overwrite `config.js`, `kiosk.css` or other unchanged files. Hard-refresh the homepage and kiosk and check V1.33 in both footers.
4. Resume queue. Test with two separate browsers: create pending Alex R, try Alex R and Alek R on the second phone, and check Alex S can register normally. Cancel the pending request and retry. Test a restricted group, partial approval and capacity changes. Test a restricted eligible substitute and both admin/public rotation paths. Check live approval count and receipt status.

## Verification and limitations
- JavaScript syntax passed for app and kiosk. Local Chromium passed seven viewport sizes for name alignment, name cleanup, typing and group signup with mock data. Mocked workflow checks passed for cancellation, partial receipt/token mapping, notification, admin popup/count/capacity/selection, and admin-null/public-PIN request routing. SQL is source-reviewed only, not executed on your Supabase database; live concurrency, eligibility and the legacy PIN counter behavior still need testing. Existing browser restrictions are not permanent hardware identities. Pending-name protection can temporarily prevent two real people with the same displayed name from registering; an admin can resolve the request. No GitHub push or live database modification was performed.

---

## Previous release reference

# Intermediate Court Queue — V1.32: Signup field alignment fix

## Changes
- First name and last initial now share an explicit grid row on desktop and mobile, including added players. The player number and remove button occupy their own row.
- Fixes the CSS-wide keyword collision in `grid-area: initial`, which reset the last-initial field placement instead of assigning it to the intended area. Consolidates earlier conflicting mobile layout overrides and keeps the name fields touch-friendly.
- Updates homepage and kiosk version/cache references to V1.32. No registration, approval, duplicate, or database logic changes. The previously discussed approval-workflow improvements are not part of this layout-only release.

## Install from V1.31
1. No new Supabase SQL is required. Keep previously installed migrations.
2. Upload the four files inside `github-pages/` to the repository root: `index.html`, `kiosk.html`, `styles.css`, `README.md`. Keep `app.js`, `config.js` and all other files unchanged.
3. Hard-refresh the website and kiosk after deployment. Confirm both footers show V1.32.

## Verify
- Open Sign up to play on a phone and desktop. First name should be on the left and Last initial on the right at the same height.
- Add several players, type in both inputs, remove an added player, then submit a valid group. Existing duplicate/approval behavior remains unchanged.
- Local Chromium geometry checks and mocked group signup regression tests were run; live iPhone Safari and Supabase were not tested. No GitHub push was made.

## Previous release reference
# Intermediate Court Queue — V1.31: Clear browser restriction message

## Changes
- Restricted browsers see an explicit message: “An admin has blocked automatic registration from this browser for violating the rules. All new signups require admin approval. Talk to an admin to get this restriction removed.”
- The restriction prompt is red and still allows the visitor to request approval. The confirmation after requesting approval and the restricted substitute confirmation use the same wording.
- Ordinary possible-duplicate prompts retain their existing title, amber styling, instructions and matched names. If both reasons apply, show the restriction plus a distinct duplicate warning. Exact duplicate errors, bans, validation, review processing and group signup remain unchanged.
- Homepage and kiosk footers now show V1.31.

## Install (from V1.30)
1. No new Supabase SQL is required. The V1.30 migration must already be installed.
2. Upload the five files in `github-pages/` to the root of the repository, replacing their older copies. Do not upload the enclosing folder itself. Preserve `config.js`, `kiosk.js` and `kiosk.css`.
3. Hard-refresh both website and kiosk; check the V1.31 footer.

## Verify
- From a browser marked Require Browser Approval, enter a unique name: confirm the red restriction notice, then Request approval. Confirm the pending message and no roster entry until approval.
- On an unrestricted browser, use a similar name with the same last initial: confirm the original possible-duplicate prompt. A different last initial should not need duplicate approval. Exact duplicates remain blocked.
- Test a restricted browser whose name is also similar to an existing signup: both warnings should be visible. Test a restricted substitute request and verify the pending message.
- Admins can remove the restriction from Approval-only browsers as before. The restriction is browser-based, not a permanent hardware identifier.

## Verification scope
JavaScript syntax and local mocked-browser checks; no live Supabase changes or GitHub pushes. Live deployment testing remains necessary.

## Previous release reference
# Intermediate Court Queue — V1.30: Approval-only browsers

## What's new
- In Admin Controls → Manage players, **Require Browser Approval** appears beside **Ban Browser Only** for linked player and substitute signups. The same option appears beside Reject + ban browser in the Signup approval queue.
- Approval-only (soft ban) restricts the browser, not a name. Existing registrations stay intact. Every future regular or group registration from that browser requires admin review, even if the names have different last initials or are unique. Exact duplicates and other existing registration rules still apply.
- Future substitute requests from restricted browsers also enter the approval queue. Pending requests do not reserve a spot or count toward attendance. Approving a substitute rechecks eligibility and the intended team; it will not silently send them to a different team if the queue moves.
- Visitors see an approval-required message and can track requests in My Signups. Approved substitute requests save their own Leave Sub Spot ownership token. Approval does not remove the restriction.
- Admins can approve/reject individual requests, hard-ban via the existing controls, or remove the approval-only restriction in the Approval-only browsers section. Restrictions persist across sessions; removing one does not automatically approve existing requests.
- V1.29 group form, name restrictions and different-last-initial matching, and V1.27 retained sub highlighting remain in place. Homepage and kiosk show V1.30.

## Installation (upgrade from V1.29)
1. Back up Supabase. Ensure V1.28 and V1.29 migrations have been installed. Pause registrations during the update if a session is underway.
2. Open `supabase/v1.30_browser_approval.txt`, copy the entire file into Supabase SQL Editor and run it. Confirm success before updating the website. This migration is transactional; it creates private tables and RPCs, not a new public roster.
3. Upload the five changed files inside `github-pages/` to the root of the vb-signup GitHub repository. Keep your existing `config.js`, `kiosk.js`, `kiosk.css` and other unchanged files.
4. Reload both website and kiosk; check the V1.30 footer. Resume the queue if paused.

## Test with two browsers
- As visitor A, register a unique name. In admin browser B, go to Manage players and choose Require Browser Approval next to A's signup. Confirm the current signup remains in place.
- From A, register a new unique name (also test a different last initial and a group). Confirm the approval prompt; submit a request. Check that no roster or attendance spot was added before approval.
- Approve one request and reject another in Signup approval queue. Check the visitor's My Signups and the public roster. Repeat with a substitute request if eligible. A called team or filled roster must not receive a stale substitute approval.
- Remove the restriction under Approval-only browsers. Future valid, unique registrations should use the normal flow again. Existing pending requests still need review. Check that the existing hard ban and normal duplicate rules still work.

## Compatibility and limitations
- V1.28+ approved group receipts provide full browser-hash associations immediately; new V1.30 registrations record their associations on the server. Older signups or pre-V1.30 substitutes may require their original browser to refresh so the server can link their private ownership claim. If the button is disabled, ask that browser to refresh, then refresh admin requests. A pending request can be restricted directly without this step.
- Browser identifiers are stored locally, not permanent physical-device identifiers. A person can evade browser restrictions by clearing storage, using incognito, or switching browsers/devices. Shared devices affect all users of that browser. This feature is not proof of identity.
- Existing hard-ban checks remain in the prior registration RPCs. A legacy hard-ban may be detected when a pending request is approved rather than when it is first submitted; it must still pass the original registration checks before entering the roster.
- The approval queue refreshes every 15 seconds while admin controls are open or the visitor has pending receipts, in addition to existing refreshes. No change to the main roster's existing polling cadence.

## Verification scope
- Base: the V1.29 changed-files package previously built from the supplied V1.28 repository ZIP.
- JavaScript syntax check passed. Local Chromium tests passed at 320×640, 390×844, 768×1024 and 1280×800 for multi-player typing, row removal/addition, name cleanup and regular group submission.
- Mock Supabase browser tests passed for the browser-restriction prompt, pending group and substitute receipts, storing approved substitute ownership, and adding/removing the restriction via the admin UI beside the existing hard-ban action.
- The migration was reviewed against the V1.28/V1.29 RPC contracts, but has NOT been executed against a PostgreSQL/Supabase instance. Actual database privileges, legacy ownership claims, capacity/race behavior and hard-ban interactions need live testing. No GitHub push or live database modification was performed.


## V1.42 — Central Restrictions & Safety
Run `supabase/v1.42_restrictions.txt` after V1.41, then upload the five changed GitHub files. The panel consolidates existing controls, with four temporary server-enforced rule overrides; restore resets only those four, not bans, session, PIN, team capacity or bell. Existing pending requests are not auto-approved. New session resets these overrides. Always-on identity/data protection cannot be disabled. No Edge Function changes.
