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
