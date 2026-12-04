# Telegram notifications from the portal

The active Apps Script integration is `apps-script/TelegramPortal.gs`. It reuses `Telegram.gs` for the existing bot credentials, recipient, state and outbox, and the deployed `PortalSync.gs` helper `portalSyncRequest_(after, commands)` for authenticated reads of the portal change feed. Credentials remain in Script Properties; none are copied to GitHub or the website.

## Operation

- `portalTelegramWorker_` runs on HEAD every minute. It requests changes with an empty command list and its own `TELEGRAM_PORTAL_CURSOR`; it never edits schedule data or calls Google Calendar.
- The initial migration snapshots existing events without sending their history. Changes after the snapshot generate messages for new registrations, edits, time changes, waiting statuses, scheduling and deletion/cancellation.
- Several edits between polls are summarized as the latest state. This is a change notification stream, not a full audit log.
- Stable notification IDs use the existing connection generation, event ID and event version. The outbox is flushed before updating state and cursor. Failed Telegram calls retry with backoff, respecting rate limits.
- A Telegram timeout after server acceptance can still duplicate a message because sendMessage has no idempotency key.
- `TELEGRAM_CONFIG.portalEnabled=true` enables the new worker; `enabled=false` makes the old version-pinned worker exit before reading Calendar. The old trigger and source are retained for recovery, but do no delivery work.
- Existing website–Sheet synchronization remains every five minutes, independently of Telegram.

## Owner actions

Run `migrateTelegramPortal` from the Apps Script editor as the project owner. The entry point checks the active/effective user identity. Repeating it does not replay history, duplicate triggers or resend the connection confirmation. Helpers end in an underscore to prevent google.script.run calls.

Diagnostics are logged without tokens or recipient identifiers: baseline count, cursor, last run, capture/send health, pending/sent counts and worker count. The existing “Nhật ký thông báo Telegram” tab records delivery results.

Do not reset `TELEGRAM_PORTAL_CURSOR`, `TELEGRAM_PORTAL_READY` or the snapshots to troubleshoot ordinary failures. Retain them so retries recover safely. To pause only portal notifications, set `portalEnabled=false` while retaining credentials and cursor; keep legacy `enabled=false`.

## Validation on 4 December 2026

- 68 existing events were baselined at cursor 71 without historical notifications.
- Migration confirmation delivered at 12:52:34 Vietnam time; Telegram message 161, one attempt, zero pending messages.
- Tests: `node tests/telegram-portal.cjs` and `node tests/telegram.cjs` passed. They cover timezone handling, registration/edit/time/status/delete notifications, baseline, repeated setup, owner gating, 429 retries, portal outage and crash replay after outbox write.
- No synthetic production schedule was created or edited for verification.
