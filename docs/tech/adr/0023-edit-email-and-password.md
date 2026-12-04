# 0023 - Edit email and password

**Status:** Accepted
**Date:** 2026-12-04

## Context

[ADR-0010](0010-accounts-email-password-self-sign-up.md) left password change and profile management out of scope, with a revisit trigger for when password change arrives. Email sending ([ADR-0021](0021-email-sending-via-smtp-and-mailpit.md)) and code verification ([ADR-0022](0022-signup-email-verification-by-code.md)) now exist, so a signed-in User can change their own credentials safely. The work item `edit-email-password` settles product and functional behaviour here; a later plan adds the technical design.

## Decision

**Scope (D1, D2, D7).** A signed-in User changes their email or their password, nothing else about the profile, on API, web, iOS and Android. Out of scope: forgot-password and reset, log out from all devices as a user feature, User deletion, other profile fields. Email verification is in scope only for the new email (D6). D7 supersedes D3; D6 supersedes D5.

**Entry point (D11).** The signed-in screen gets two secondary buttons, Change email and Change password. Each opens its own screen with a Cancel button. No settings screen.

**Re-authentication (D8).** Both forms ask for the current password. A wrong one shows "Incorrect password" under the field and is throttled like log in: 5 failures per 15 minutes per User, then "Too many attempts, try again later".

**Change password (D12, D19).**

- Fields: current password, new password (8-128), confirm new password. Messages and validation timing follow sign-up and [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md).
- A new password equal to the current one is allowed.
- Success returns to the signed-in screen with a "Password changed" status.
- Every other session of the User is revoked; the current device stays signed in. Revoked devices land on log in, without a message, on their next request (D9, D19). No user-facing log-out-everywhere button.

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

Technical design: to be added by the plan.

## Rationale

Both changes are the smallest credential edits that need no reset flow. Asking for the current password stops a left-open or stolen session from taking the account over, and the existing throttle model is reused for it. Verifying the new email by code reuses the ADR-0022 flow and avoids reopening the email-squatting risk it closed. Revoking other sessions on a password change kills a stolen session while the current device avoids a needless log in; an email is not a secret, so its change keeps every session. The notice tells the owner of a hijacked account, and the mailer already exists and never throws.

## Alternatives Considered

- Leave the new email unverified, as at sign-up before ADR-0022 (D5): rejected, it reopens email squatting now that verification exists (D6).
- Revoke all sessions including the current one on password change: rejected, a needless log in (D9).
- A user-facing log-out-everywhere button: out of scope (D7).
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
