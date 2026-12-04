# 0024 - Password reset by emailed code

**Status:** Accepted
**Date:** 2026-12-04

## Context

A User who forgot their password has no way back: reset was left out of scope by [ADR-0010](0010-accounts-email-password-self-sign-up.md), [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md), [ADR-0022](0022-signup-email-verification-by-code.md) and [ADR-0023](0023-edit-email-and-password.md). Email sending (0021), typed codes (0022) and password change with session revocation (0023) now exist, so reset needs no new channel. The work item `forgot-password` settles product and functional behaviour here (D1-D13). The technical design (endpoints, storage, token handling) is not decided yet: the tech grill will amend this ADR.

## Decision

- **Problem and scope (D1, D2, D4).** A User, verified or not, who forgot their password sets a new one by proving control of their email, then is signed in. Ships on API, web, iOS and Android together, for the smallest flow: Log in, Forgot password?, enter email, enter code and new password, signed in.
- **Code, not link (D3).** An emailed 6-digit code typed by the User, as in ADR-0022. No link.
- **No account disclosure (D6).** A request always leads to the same next screen ("If an account exists for {email}, we sent a code"). A code is sent only when the User exists; an unknown email sends nothing.
- **Entry point (D9).** A "Forgot password?" link on Log in, right below the Password field, with a target of at least 44pt, 48dp or 44px. The email typed on Log in prefills the next screen.
- **Screen "Reset your password" (D10).** One Email field (log-in rules: trimmed, case-insensitive, valid format), "Send code" disabled until valid ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md)), "Back to log in". Sending always moves on (D6).
- **Screen "Choose a new password" (D11).** One screen: generic text with the email, 6-box code field, New password (8 to 128, show/hide), "Reset password" disabled until the code has 6 digits and the password fits the rule, "Resend code" with a 60 s countdown, "Back to log in". The same password as before is allowed.
- **After a successful reset (D7, D8).** This device gets a new session (signed in); every existing session of the User is revoked; the "Your Harness password was changed" notice email is sent (as in ADR-0023). A reset also marks an unverified User verified, since the code is the same proof as sign-up verification.
- **Side effects (D13).** Requesting a reset replaces any active code of the User: one active code per User, so a pending sign-up code stops working. A successful reset clears the failed log-in counter for that email and voids any pending email change.
- **Errors (D12).** Wrong code: "Incorrect code" on the code field, password kept. Expired code or 5 wrong attempts: "This code has expired. Send a new one." Send cap (5 per address per hour, shared with the other verification sends) or throttle: "Too many attempts, try again later". Unknown email: same flow, nothing sent. An SMTP failure is only logged, never shown. A web refresh or app kill drops the pending reset and returns to Log in.
- **Out of scope, known limits (D5).** Magic links, SMS or 2FA, security questions, recovery without email access (a User who lost their mailbox stays locked out), persistent throttles (counters stay in memory, reset on restart and per instance, like [ADR-0012](0012-login-and-sign-up-throttling.md)), analytics. Sign-up and email change still disclose existing emails; accepted, not a reason to add an unauthenticated channel.
- **Success signal (D5).** A User who forgot their password signs back in unaided, shown by tests and a manual run; no metric.

## Rationale

Typed codes reuse the ADR-0022 code, mailer and screens, and avoid deep or universal links and a new token model. Same-answer requests keep the log-in stance of ADR-0010 on disclosure. Revoking all sessions ejects anyone holding a stolen one, mirroring ADR-0023. Verifying on reset adds nothing to ask a second code for. One code per User is the existing model, and proving email control is a fair reason to lift a log-in lockout.

## Alternatives Considered

- Emailed link: needs deep links on mobile and a new token model; rejected (D3).
- Telling the User when no account exists: discloses accounts through an unauthenticated channel; rejected (D6).
- Keeping other sessions alive after a reset: leaves a stolen session in place; rejected (D7).

## Consequences

- A forgotten password is recoverable on all four platforms with no new infrastructure.
- A reset request cancels a pending sign-up code of the same User.
- Throttles stay in memory: limits can be exceeded across instances or after a restart; revisit with ADR-0012.
- Without email access there is still no recovery.
- The technical design is open and will be added here after the tech grill.

## History

| Date | Change |
|---|---|
| 2026-12-04 | Created (product and functional decisions D1-D13) |
