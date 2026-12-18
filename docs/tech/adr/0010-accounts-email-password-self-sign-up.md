# 0010 - Users: email and password, self sign-up (email verification added by ADR-0022)

**Status:** Accepted
**Date:** 2026-11-28

## Context

No part of Harness knows who is using it. The login-logout work item (D1-D6, D9, D10) needs a first notion of user on the API, web, iOS and Android. No email infrastructure exists. Product and functional choices only; the technical mechanism is decided at planning.

## Decision

- A user is identified by an email plus a password (D5, renamed from account by D38). Users are created by self sign-up on every client; there are no seeded-only users (D2).
- Email is trimmed, case-insensitive and format-checked. Password is 8 to 128 characters with no other rule; sign-up has a confirmation field checked on the client and a show/hide toggle (D9). The API enforces the same rules.
- After a successful sign-up the user is signed in at once (D9). Amended by [ADR-0022](0022-signup-email-verification-by-code.md): the person is signed in after verifying their email with a code.
- The email was not verified at sign-up (D6). Superseded by [ADR-0022](0022-signup-email-verification-by-code.md): sign-up now verifies the email with a 6-digit code, and unverified users hold no session.
- Log in errors are generic ("Incorrect email or password") so they never reveal whether a user exists. Sign up with a taken email says so ("An account already exists with this email"), the accepted standard trade-off (D10).
- Out of scope: password reset or change, SSO or social login, MFA, roles, profile management, analytics (D4).

## Rationale

Email plus password is standard, unique and reusable for a later password reset. Self sign-up proves the whole flow through the product rather than a dev seed. Length-only password rule follows NIST guidance. No verification because no email infrastructure exists.

## Consequences

- Sign-up can be abused with emails the person does not own; limited only by throttling ([0012](0012-login-and-sign-up-throttling.md)).
- Sign-up discloses whether an email is registered.
- First feature to store data: brings the first business schema.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
| 2026-11-29 | Domain term Account replaced by User (D38); the "An account already exists with this email" message is unchanged |
| 2026-12-03 | Email sending infrastructure now exists ([ADR-0021](0021-email-sending-via-smtp-and-mailpit.md)) but sign-up is still not verified; the revisit trigger stays |
| 2026-12-03 | Email verification at sign-up decided in [ADR-0022](0022-signup-email-verification-by-code.md): title, the D6 and D9 lines point to it; the revisit trigger is met |
| 2026-12-04 | Email and password change now exist ([ADR-0023](0023-edit-email-and-password.md)): the "password reset or change, profile management" out-of-scope line no longer holds for those two; reset and other profile fields stay out; the revisit trigger is met |
| 2026-12-04 | Password reset is now decided in [ADR-0024](0024-password-reset-by-emailed-code.md): the "password reset" out-of-scope line and the "later password reset" rationale no longer hold |
| 2026-12-05 | User deletion is now decided in [ADR-0025](0025-user-deletion.md): the "user deletion" out-of-scope mention in D4 no longer holds |
| 2026-12-06 | Profile is now decided in [ADR-0029](0029-user-profile.md): the "profile management" out-of-scope line no longer holds |
| 2026-12-18 | The "MFA" out-of-scope mention no longer holds for passkeys: an opt-in passkey second factor is decided in [ADR-0039](0039-passkey-as-an-opt-in-second-factor.md); other factors stay out |
