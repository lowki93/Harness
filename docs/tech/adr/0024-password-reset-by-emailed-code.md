# 0024 - Password reset by emailed code

**Status:** Accepted
**Date:** 2026-12-04

## Context

A User who forgot their password has no way back: reset was left out of scope by [ADR-0010](0010-accounts-email-password-self-sign-up.md), [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md), [ADR-0022](0022-signup-email-verification-by-code.md) and [ADR-0023](0023-edit-email-and-password.md). Email sending (0021), typed codes (0022) and password change with session revocation (0023) now exist, so reset needs no new channel. The work item `forgot-password` settles product and functional behaviour here (D1-D13). The tech grill settled the technical design (D15-D22).

## Decision

- **Problem and scope (D1, D2, D4).** A User, verified or not, who forgot their password sets a new one by proving control of their email, then is signed in. Ships on API, web, iOS and Android together, for the smallest flow: Log in, Forgot password?, enter email, enter code and new password, signed in.
- **Code, not link (D3).** An emailed 6-digit code typed by the User, as in ADR-0022. No link.
- **No account disclosure (D6).** A request always leads to the same next screen ("If an account exists for {email}, we sent a code"). A code is sent only when the User exists; an unknown email sends nothing.
- **Entry point (D9).** A "Forgot password?" link on Log in, right below the Password field, with a target of at least 44pt, 48dp or 44px. The email typed on Log in prefills the next screen.
- **Screen "Reset your password" (D10).** One Email field (log-in rules: trimmed, case-insensitive, valid format), "Send code" disabled until valid ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md)), "Back to log in". Sending always moves on (D6).
- **Screen "Choose a new password" (D11).** One screen: generic text with the email, 6-box code field, New password (8 to 128, show/hide), "Reset password" disabled until the code has 6 digits and the password fits the rule, "Resend code" with a 60 s countdown, "Back to log in". The same password as before is allowed.
- **After a successful reset (D7, D8).** This device gets a new session (signed in); every existing session of the User is revoked; the "Your Harness password was changed" notice email is sent (as in ADR-0023). A reset also marks an unverified User verified, since the code is the same proof as sign-up verification.
- **Side effects (D13).** Requesting a reset replaces any active code of the User: one active code per User, so a pending sign-up code stops working. A successful reset clears the failed log-in counter for that email and voids any pending email change.
- **Errors (D12).** Wrong code: "Incorrect code" on the code field, password kept. Expired code or 5 wrong attempts: "This code has expired, send a new one". Send cap (5 per address per hour, shared with the other verification sends) or throttle: "Too many attempts, try again later". Unknown email: same flow, nothing sent. An SMTP failure is only logged, never shown. A web refresh or app kill drops the pending reset and returns to Log in.
- **Storage (D15).** New table `password_resets` (migration 0004): `user_id` primary key, unique `token_hash`, `code_hash`, `expires_at`, `attempts`, hashes SHA-256 as in ADR-0022. `email_verifications` is not reused: it is bound to the password hash and marks the User verified on consume. Requesting a reset also cancels the User's active verification code.
- **Contract (D16).** `POST /v1/auth/password-reset {email}` answers `202 {resetToken}` for every valid email: an unknown email gets a random token that is never stored, and the 5 sends per address per hour cap counts unknown emails too (`400` invalid, `429 too_many_attempts`). `POST /v1/auth/password-reset/confirm {resetToken, code, newPassword}` answers `200` with the session (cookie on web, token on mobile), or `400 incorrect_code`, `code_expired`, invalid input, or `429`. No resend endpoint: "Resend code" calls the request endpoint again and replaces the token.
- **Unknown token (D17).** Confirm answers `incorrect_code` for a token it does not know. Known limit: a real account turns to `code_expired` after 5 wrong attempts and a fake token never does; seeing it needs a reset email sent to the victim and 5 burnt attempts. Revisit if the sign-up `409` disclosure is ever closed.
- **Confirm (D18).** A `PasswordResetService` in the identity context, with a `PasswordResetRepository` port ([ADR-0016](0016-api-layering-by-bounded-context-and-versioned-routes.md) layering). The attempt is reserved atomically and the code compared in constant time. One transaction then sets the new password hash, sets `email_verified_at` when empty, and deletes the reset row, the verification row, the pending email change and every session of the User. A new session is opened after it, the log-in failures are forgotten, and the notice email is sent fire-and-forget.
- **Throttles (D19).** The log-in throttle gains `forget(email)`, exposed by the session service. Reset reuses the verification send cap and adds no throttle on confirm: 5 attempts per code and 5 sends per hour, as for verification.
- **Clients (D20).** Web: routes `/password-reset` and `/password-reset/confirm`, a pending reset (email, token) kept apart from the pending verification. iOS and Android: auth routes `forgotPassword` and `resetPassword`, repository methods to request and confirm, an in-memory pending store; the prefilled email goes through the repository, since routes carry no data. New strings in English and French; existing code and throttle messages reused.
- **Logging (D21).** Reset requested, reset completed (user id), confirm failures by code, SMTP failures; never an email address.
- **Tests (D22).** API route tests through the app with in-memory repositories, a recording mailer and a fake clock, plus a Kysely contract suite for `password_resets`. Web page tests with a stubbed `fetch`. iOS and Android view-model, endpoint and network tests with mocks; they run in their own CI, outside `bun run verify`.
- **Out of scope, known limits (D5).** Magic links, SMS or 2FA, security questions, recovery without email access (a User who lost their mailbox stays locked out), persistent throttles (counters stay in memory, reset on restart and per instance, like [ADR-0012](0012-login-and-sign-up-throttling.md)), analytics. Sign-up and email change still disclose existing emails; accepted, not a reason to add an unauthenticated channel.
- **Success signal (D5).** A User who forgot their password signs back in unaided, shown by tests and a manual run; no metric.

## Rationale

Typed codes reuse the ADR-0022 code, mailer and screens, and avoid deep or universal links and a new token model. Same-answer requests keep the log-in stance of ADR-0010 on disclosure. Revoking all sessions ejects anyone holding a stolen one, mirroring ADR-0023. Verifying on reset adds nothing to ask a second code for. One code per User is the existing model, and proving email control is a fair reason to lift a log-in lockout.

## Alternatives Considered

- Emailed link: needs deep links on mobile and a new token model; rejected (D3).
- Reusing `email_verifications` with a purpose column: changes its primary key and its verify logic; rejected (D15).
- A resend endpoint: answering a fake token differently would disclose it; rejected (D16).
- Telling the User when no account exists: discloses accounts through an unauthenticated channel; rejected (D6).
- Keeping other sessions alive after a reset: leaves a stolen session in place; rejected (D7).

## Consequences

- A forgotten password is recoverable on all four platforms with no new infrastructure.
- A reset request cancels a pending sign-up code of the same User.
- Throttles stay in memory: limits can be exceeded across instances or after a restart; revisit with ADR-0012.
- Without email access there is still no recovery.
- A pending email change is voided explicitly by the reset: a password change alone never did it.

## History

| Date | Change |
|---|---|
| 2026-12-04 | Created (product and functional decisions D1-D13) |
| 2026-12-04 | Technical design added (D15-D22) |
