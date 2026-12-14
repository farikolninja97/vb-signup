# Intermediate Court Queue — V1.45 (Automatic rule reviews)

Install on V1.44 (V1.43 minimum, using the included V1.44 prerequisite). Do not reset your data. See setup/INSTALL-V1.45.md. No change to config.js, Apple Watch shortcuts, Pushover keys or PIN.

- Reviews combines approvals, similar-name alerts and automatic rule alerts. Watch notifications are batched each minute if approval notifications are enabled. Repeated reports are deduplicated and limited; browser reports are advisory and unverified. No raw SQL errors, PINs, private tokens or contact information are included. Browser identifiers are pseudonymous and not proof of identity.
- Second/third waiting team substitutes and unregistered substitutes may request a one-time exception. An admin may allow once, dismiss, or revoke an unused approval. The original requesting browser retries the exact name/source/target within five minutes; no spot is reserved. The server rechecks capacity, duplicate names, hard bans, opt-out, queue/session state and ownership. Only a server-confirmed eligible rule alert may grant an exception. Existing restrictions are not weakened globally.
- Browser & Name Restrictions is a separate top-level admin group; the existing name/browser switches and all ban management controls are moved there, not copied. Other controls stay in Restrictions & Safety.
- Capacity and exact duplicate names are not new review requests or exceptions. Ownership, invalid/offensive-name checks, player opt-outs, queue integrity and bell cooldown cannot be individually bypassed. Other alerts point to existing controls or correction steps. Only actual failed attempts in the updated website are collected; cached/legacy clients and kiosk-only attempts may not appear. Report limits mean not every attempt generates a Watch alert.

Local syntax, static checks and simulated UI tests are not live Supabase testing. Install outside play and test the SQL and notifications on your own project. No GitHub push performed.
