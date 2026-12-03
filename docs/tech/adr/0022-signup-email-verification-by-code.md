# 0022 - Sign-up email verification by code

**Status:** Accepted
**Date:** 2026-12-03

## Context

[ADR-0010](0010-accounts-email-password-self-sign-up.md) left sign-up unverified because no email existed, so anyone can create a user with an email they do not own. [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md) added the sending path and named verification its first consumer. The work item `signup-email-verification` (D1) closes that risk and gives later features (password reset, email change) an email they can trust. Product and functional behaviour is settled here; the technical design (tables, endpoints, error codes) is settled by the plan.

## Decision

- An unverified user holds no session and can reach nothing. Sign-up no longer signs the person in; log in of an unverified user is refused (D2). Sessions exist for verified users only, so no verified check is needed in the session middleware and `GET /v1/users/me` is unchanged (D12).
- The person proves ownership with a 6-digit code sent by email and typed into a code screen on web, iOS and Android, with one-time-code autofill where the platform offers it. No link (D6). The email is plain text, English, subject "Your Harness verification code", with the code, its 15 minute validity and an ignore-if-not-you line (D14).
- Sign-up succeeds even if the send fails: the user is created unverified and lands on the code screen, where Resend code is the fallback. No send error is shown, since a timeout (ADR-0021) is unknown, not failed (D7).
- Log in of an unverified user: right password is refused, a new code is sent (within the send limits) and the client shows the code screen; wrong password gives the usual "Incorrect email or password", so the unverified state is never disclosed without the password (D8).
- Sign-up with an email held by an unverified user replaces it: new password, earlier codes void, new code sent. Only whoever set the current password can complete verification. An email held by a verified user still gets 409 `email_taken` (D9).
- Code rules: 6 digits, valid 15 minutes, one active code per user (a new code voids the previous one), 5 wrong attempts burn the code and a new one must be requested (D10). A code submitted for an already verified user is answered like an incorrect code (D17).
- Send limits: Resend code disabled for 60 s after each send with a countdown; at most 5 sends per email per hour across sign-up, log in and resend; beyond that the existing "Too many attempts, try again later" (D11).
- A correct code verifies the user for good and opens a session at once, landing on the signed-in screen (D12).
- Existing users are marked verified by the migration, since only dev users exist (D3).
- The check-your-email screen (six digit boxes over one hidden labelled input, Verify gated per [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md), Resend countdown, Back to log in) follows D18, which supersedes D13; accessibility follows the existing auth screens (D15). Leaving the screen returns to log in, which sends a new code (D8).
- Known limits: send and attempt counters are in memory per API instance like [ADR-0012](0012-login-and-sign-up-throttling.md), reset on restart; revisit when the API runs on several instances. Sign-up still discloses that a verified email exists (409), the trade-off of ADR-0010 (D16).
- Out of scope: email change (paused work item 20261202-edit-email-password), password reset, HTML emails and branding, queue and retries, bounce and complaint handling, production deployment and real domain, analytics (D4).
- Success signal: in dev the email lands in Mailpit, the code verifies the user, then log in succeeds; in tests an unverified user cannot log in (D5).
- Technical design is not decided here; the plan settles it.

## Rationale

A flag or banner alone leaves the email-squatting risk open, and a grace period adds complexity nobody needs today, so unverified users lose everything signed in. A code works the same on the three clients with no public web URL, no deep links and no cookie SameSite issue, and keeps the person in the app. Replacing unverified users frees squatted emails, and binding verification to the current password stops a re-sign-up race from taking a user over. Short validity plus the attempt cap make guessing 6 digits impractical, and the send limits cap the abuse and cost vector ADR-0021 flagged. Keeping sessions for verified users only removes any verified check elsewhere.

## Alternatives Considered

- Verification link: rejected, it needs a public web URL, deep links on mobile and runs into SameSite=Strict cookie issues (D6).
- Flag or banner for unverified users, or a grace period: rejected, the squatting risk stays open or complexity grows (D2).
- Show a send error on sign-up: rejected, a timeout may still deliver and sign-up must not depend on SMTP (D7).
- 409 on an email held by an unverified user: rejected, it would let a squatter block the real owner (D9).
- Disclose the unverified state on a wrong password: rejected, it leaks account state (D8).

## Consequences

- Sign-up no longer ends signed in; each client gains a code screen and a resend flow.
- First consumer of the mailer from ADR-0021, which gets wired into the API.
- Counters reset on restart and are per instance; a determined attacker can exceed limits across instances later.
- Delivery depends on the provider: a user whose email never arrives can only retry within the limits.
- Sign-up still discloses verified emails.

## History

| Date | Change |
|---|---|
| 2026-12-03 | Created |
