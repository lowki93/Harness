# 0023 - Edit email and password

**Status:** Accepted
**Date:** 2026-12-04

## Context

[ADR-0010](0010-accounts-email-password-self-sign-up.md) left password change and profile management out of scope, with a revisit trigger for when password change arrives. Email sending ([ADR-0021](0021-email-sending-via-smtp-and-mailpit.md)) and code verification ([ADR-0022](0022-signup-email-verification-by-code.md)) now exist, so a signed-in User can change their own credentials safely. The work item `edit-email-password` settles product and functional behaviour here; the technical design is in the Technical design section below.

## Decision

**Scope (D1, D2, D7).** A signed-in User changes their email or their password, nothing else about the profile, on API, web, iOS and Android. Out of scope: forgot-password and reset, log out from all devices as a user feature (later decided in [ADR-0028](0028-device-list-and-remote-log-out.md)), User deletion, other profile fields. Email verification is in scope only for the new email (D6). D7 supersedes D3; D6 supersedes D5.

**Entry point (D11).** The signed-in screen gets two secondary buttons, Change email and Change password. Each opens its own screen with a Cancel button. No settings screen.

**Re-authentication (D8).** Both forms ask for the current password. A wrong one shows "Incorrect password" under the field and is throttled like log in: 5 failures per 15 minutes per User, then "Too many attempts, try again later".

**Change password (D12, D19).**

- Fields: current password, new password (8-128), confirm new password. Messages and validation timing follow sign-up and [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md).
- A new password equal to the current one is allowed.
- Success returns to the signed-in screen with a "Password changed" status.
- Every other session of the User is revoked; the current device stays signed in. Revoked devices land on log in, without a message, on their next request (D9, D19). No log-out-everywhere button in this work item (added by [ADR-0028](0028-device-list-and-remote-log-out.md)).

**Change email (D6, D13, D14, D15, D18).**

- Fields: new email, current password. The new email equal to the current one gives "This is already your email". One held by a verified User gives "An account already exists with this email".
- Submit sends a 6-digit code to the new email and opens the Check-your-email screen with the sign-up code rules of ADR-0022: 15 minutes, 5 attempts, 60 s resend cooldown, 5 sends per email per hour.
- The old email stays the login until the code is confirmed. The right code replaces the email at once; the User stays signed in on every device and returns to the signed-in screen showing the new email with an "Email changed" status.
- Leaving the code screen, or an expired code, cancels the change; the old email keeps working.
- One pending email change at a time: a new request voids the previous code. The pending change lives in memory on the device; a refresh or app kill cancels it, as for sign-up verification.
- If the target email is taken between request and confirm: verified by another User, confirm fails with "An account already exists with this email"; held by an unverified User, that User is removed and the confirmed change wins, as sign-up replacement does (ADR-0022 D9).

**Security notice (D10, D20).** A plain-text English notice is emailed on every change, fire-and-forget; a send failure never blocks the change. An email change notifies the old address once the change is confirmed ("Your Harness email was changed"); a password change notifies the current address ("Your Harness password was changed"). Each carries the time and an if-this-wasn't-you line.

**Errors and accessibility (D16, D17).** Network and server failures show the usual ErrorBanner ("Something went wrong, try again later"); an expired session returns to log in with "Your session has expired, please log in again". Accessibility follows the auth screens: labels, announced errors, 44 pt targets, the code field; the "Password changed" and "Email changed" statuses are announced to screen readers.

**Success signal (D4).** After a change the User logs in with the new credentials and the old ones are rejected. No analytics.

## Technical design

**Contract (D21).** Session-protected routes under `/v1/users/me`, no token; the session identifies the User, and 401 on `/users/me` means the session ended for every client.

| Route | Result |
|---|---|
| `POST /v1/users/me/password` `{currentPassword, newPassword}` | 204; 403 `incorrect_password` (new code); 429 `too_many_attempts` |
| `POST /v1/users/me/email` `{newEmail, currentPassword}` | 204 (code sent); 400 `email_unchanged` (new code); 403 `incorrect_password`; 409 `email_taken`; 429 `too_many_attempts` |
| `POST /v1/users/me/email/verify` `{code}` | 200 `{email}`; 400 `incorrect_code`; 400 `code_expired`; 409 `email_taken` |
| `POST /v1/users/me/email/resend` | 204; 429 `too_many_attempts` |

New error codes: `incorrect_password`, `email_unchanged`. Error bodies stay `{code}` only.

**Data model (D22).** Migration 0003 adds `email_changes`: `user_id` primary key references `users` on delete cascade, `new_email`, `code_hash`, `expires_at`, `attempts`. One row per User; a new request replaces it (D18 on the server side). It reuses `generateCode`, sha256 hashing and the constant-time compare, and leaves the sign-up `email_verifications` row and its guards untouched.

**Throttling (D23).**

- Wrong current password: a new per-User throttle, 5 failures per 15 minutes, built with `createThrottle`. Per-User stops guessing from an open session.
- Code sends: one send throttle (5 per address per hour) built in `identity/index.ts` and injected into both the verification service and the email-change service, so the cap holds per address across flows.
- Counters are in memory (ADR-0012); wrong code attempts are counted in the database row.

**API code split (D24).**

- New identity `account-service`: `changePassword`, `requestEmailChange`, `confirmEmailChange`, `resendEmailChange`.
- New `EmailChangeRepository` port, Kysely adapter, in-memory fake and contract suite.
- `UserRepository` gains `updatePassword` (guarded by the old hash), `updateEmail` (unique violation becomes `email_taken`) and `deleteUnverifiedByEmail`.
- `SessionRepository` gains `deleteOthers(userId, keepSessionId)`.
- The code email and the notice emails are built in the domain, like `verificationEmail`. Sign-up verification stays untouched.

**Concurrency (D25).** No transactions; single-statement guards as in ADR-0022.

- Atomic attempt reservation on the pending row.
- Confirm: remove the unverified holder of the new email, update the email with the unique constraint as final arbiter (409 `email_taken`), then delete the pending row.
- Password: update only where the hash is still the old one, then revoke the other sessions.

**Web client (D26).** Signed-in routes `/account/password`, `/account/email` and `/account/email/verify`, with `resolveRoute` reworked. Three new pages compose `CodeField`; the sign-up `CheckEmailPage` is untouched, which avoids parameterising the sign-up flow and its sign-in side effect. The pending change lives in session memory. The success status shows on the signed-in page with `role=status`.

**iOS and Android clients (D27).**

- `AppRoute` gains `changePassword`, `changeEmail` and `confirmEmail`; `SignedInViewModel` gets the router.
- `UserRepository` gains the four actions, keeps the pending email in memory and updates the stored email on confirm so the signed-in User refreshes.
- `AuthError` gains `incorrectPassword` and `emailUnchanged`.
- New screens reuse `CodeField` and `CountdownFormatter`.
- The success status is a one-shot read by the signed-in screen (like `consumeSignOutReason`), shown as announced text under the email card; no new component or token.

**Observability (D28).** `account_password_changed`, `account_email_change_requested`, `account_email_changed`, `account_email_change_failed`, `auth_throttled {action: password_check}`. Ids only; never email, password, code or token.

**Tests (D28).** Existing seams, no new one: API route tests on `createApp` with fakes and the recording mailer, repository contract suites (fake and Postgres), web page tests, iOS and Android view model and network tests.

## Rationale

Both changes are the smallest credential edits that need no reset flow. Asking for the current password stops a left-open or stolen session from taking the account over, and the existing throttle model is reused for it. Verifying the new email by code reuses the ADR-0022 flow and avoids reopening the email-squatting risk it closed. Revoking other sessions on a password change kills a stolen session while the current device avoids a needless log in; an email is not a secret, so its change keeps every session. The notice tells the owner of a hijacked account, and the mailer already exists and never throws.

## Alternatives Considered

- Leave the new email unverified, as at sign-up before ADR-0022 (D5): rejected, it reopens email squatting now that verification exists (D6).
- Revoke all sessions including the current one on password change: rejected, a needless log in (D9).
- A user-facing log-out-everywhere button: out of scope (D7); later added by [ADR-0028](0028-device-list-and-remote-log-out.md).
- A settings screen: rejected, two buttons on the only signed-in screen are the smallest reach (D11).
- Block the change when the notice fails to send: rejected, delivery must not gate the change (D10).

## Consequences

- The signed-in screen gains two entry points; each client gains two screens and reuses the code screen.
- A stolen session cannot survive a password change; changing the email from one needs the current password and a code sent to the new address.
- Email change is a security-sensitive path: throttling counters are in memory like ADR-0012 and reset on restart.
- Delivery of the code and notices depends on the provider; a failed notice is silent.

## History

| Date | Change |
|---|---|
| 2026-12-04 | Created |
| 2026-12-04 | Added Technical design (D21-D28): contract, email_changes table, throttling, API code split, concurrency, clients, observability, tests |
| 2026-12-04 | Forgot-password and reset are now decided in [ADR-0024](0024-password-reset-by-emailed-code.md); the "forgot-password and reset" out-of-scope mention no longer holds |
| 2026-12-05 | User deletion is now decided in [ADR-0025](0025-user-deletion.md): the "User deletion" out-of-scope mention no longer holds |
| 2026-12-06 | The "log out from all devices" out-of-scope statements no longer hold: see [ADR-0028](0028-device-list-and-remote-log-out.md) |
| 2026-12-06 | The "nothing else about the profile" scope no longer holds: username, full name and profile photo are covered by [ADR-0029](0029-user-profile.md) |
| 2026-12-18 | Passkey 2FA does not add a passkey step to email or password change; current password only ([ADR-0039](0039-passkey-as-an-opt-in-second-factor.md) D12) |
