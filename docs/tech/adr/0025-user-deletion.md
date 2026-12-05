# 0025 - User deletion

**Status:** Accepted
**Date:** 2026-12-05

## Context

A User can sign up, log in, change their email and password and reset a forgotten password, but cannot leave. [ADR-0010](0010-accounts-email-password-self-sign-up.md) and [ADR-0023](0023-edit-email-and-password.md) left User deletion out of scope. Right to erasure (GDPR) and the App Store and Google Play rules require in-app deletion for apps that create accounts. The work item `delete-account` settles product and functional behaviour here (D1-D5, D7, D9). The HTTP route, schema and code structure are not decided here: API shape: see the plan, or a later update to this ADR.

## Decision

- **Who and why (D1).** Self-service: a signed-in User deletes their own User from the app, with no support step.
- **Immediate and permanent (D2).** The `users` row and everything attached (sessions, verification codes, pending email change, pending reset) are removed. No grace period, no soft delete, no restore. The email is free for a new sign-up at once.
- **Platforms (D3).** API, web, iOS and Android ship it together.
- **Out of scope (D4).** Data export, admin deletion, a leave-reason survey, log out of all devices as its own feature. Success signal: a deleted User can no longer log in, their other devices land on Log in, and the API logs the observability event `user_deleted` with ids only.
- **Confirmation (D5).** Deletion needs the current password, re-checked as for Change email and Change password ([ADR-0023](0023-edit-email-and-password.md)): wrong password answers `403 incorrect_password`; the per-User throttle of 5 failures in 15 minutes, shared with those flows, answers `429`. The password doubles as the confirmation and protects against a stolen session.
- **Notice email (D7).** A fire-and-forget "Your Harness account was deleted" email goes to the User's address, with the UTC time and an "if this wasn't you" line, like the changed notices of ADR-0023. A send failure is only logged, never with the recipient.
- **Words (D9).** "Delete account" in user-facing copy only; "User deletion" in code, API and docs (the term Account is retired, see the glossary).
- **Not decided here.** HTTP route, schema changes, code structure and screen details: see the plan.

## Rationale

Self-service erasure meets the legal and store requirements with the smallest feature. Hard delete reuses the existing cascades and needs no scheduled job or new state. Re-entering the password reuses the Change password pattern and its throttle. The notice leaves a trace if a session was stolen.

## Alternatives Considered

- Grace period or soft delete: needs a scheduled job and a new User state; rejected (D2).
- Deletion by support only: fails the in-app store requirement; rejected (D1).

## Consequences

- Deleted data cannot be recovered; the confirmation screen must say so.
- A deleted User's email can be taken by anyone at once.
- Other devices find out only on their next server call, when they land on Log in.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created |
