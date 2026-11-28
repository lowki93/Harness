# 0010 - Accounts: email and password, self sign-up, no email verification

**Status:** Accepted
**Date:** 2026-11-28

## Context

No part of Harness knows who is using it. The login-logout work item (D1-D6, D9, D10) needs a first notion of account on the API, web, iOS and Android. No email infrastructure exists. Product and functional choices only; the technical mechanism is decided at planning.

## Decision

- An account is identified by an email plus a password (D5). Accounts are created by self sign-up on every client; there are no seeded-only accounts (D2).
- Email is trimmed, case-insensitive and format-checked. Password is 8 to 128 characters with no other rule; sign-up has a confirmation field checked on the client and a show/hide toggle (D9). The API enforces the same rules.
- After a successful sign-up the user is signed in at once (D9).
- The email is not verified at sign-up (D6). Known limit: anyone can sign up with an email they do not own. Revisit when email sending or password reset arrives.
- Log in errors are generic ("Incorrect email or password") so they never reveal whether an account exists. Sign up with a taken email says so ("An account already exists with this email"), the accepted standard trade-off (D10).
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
