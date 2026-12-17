# 0025 - User deletion

**Status:** Accepted
**Date:** 2026-12-05

## Context

A User can sign up, log in, change their email and password and reset a forgotten password, but cannot leave. [ADR-0010](0010-accounts-email-password-self-sign-up.md) and [ADR-0023](0023-edit-email-and-password.md) left User deletion out of scope. Right to erasure (GDPR) and the App Store and Google Play rules require in-app deletion for apps that create accounts. The work item `delete-account` settles product and functional behaviour here (D1-D5, D7, D9) and the tech shape (D11-D14). The API shape and client behaviour were settled afterwards (D11-D14).

## Decision

- **Who and why (D1).** Self-service: a signed-in User deletes their own User from the app, with no support step.
- **Immediate and permanent (D2).** The `users` row and everything attached (sessions, verification codes, pending email change, pending reset) are removed. No grace period, no soft delete, no restore. The email is free for a new sign-up at once.
- **Platforms (D3).** API, web, iOS and Android ship it together.
- **Out of scope (D4).** Data export, admin deletion, a leave-reason survey, log out of all devices as its own feature (later decided in [ADR-0028](0028-device-list-and-remote-log-out.md)). Success signal: a deleted User can no longer log in, their other devices land on Log in, and the API logs the observability event `user_deleted` with ids only.
- **Confirmation (D5).** Deletion needs the current password, re-checked as for Change email and Change password ([ADR-0023](0023-edit-email-and-password.md)): wrong password answers `403 incorrect_password`; the per-User throttle of 5 failures in 15 minutes, shared with those flows, answers `429`. The password doubles as the confirmation and protects against a stolen session.
- **Notice email (D7).** A fire-and-forget "Your Harness account was deleted" email goes to the User's address, with the UTC time and an "if this wasn't you" line, like the changed notices of ADR-0023. A send failure is only logged, never with the recipient.
- **Words (D9).** "Delete account" in user-facing copy only; "User deletion" in code, API and docs (the term Account is retired, see the glossary).
- **Route (D11).** `POST /v1/users/me/delete` with body `{currentPassword}`, behind the existing session middleware. Answers `204` and clears the web session cookie. No new error code: `invalid_input`, `unauthenticated`, `session_expired`, `incorrect_password`, `too_many_attempts`.
- **Delete (D14).** One `DELETE FROM users WHERE id` statement relying on the existing `ON DELETE CASCADE` foreign keys: no migration, no transaction. Order: check password, capture the email, delete, send the notice, log `user_deleted` with `user_id` only. Clients clear their local session storage with a "user deleted" sign-out reason.
- **Banner (D12).** "Your account was deleted." reuses the existing Log in banner.
- **Danger button (D13).** A `danger` variant is added to the house button on web, iOS and Android, built from the existing danger tokens ([design system](../../design/README.md)).

## Rationale

Self-service erasure meets the legal and store requirements with the smallest feature. Hard delete reuses the existing cascades and needs no scheduled job or new state. Re-entering the password reuses the Change password pattern and its throttle. The notice leaves a trace if a session was stolen.

## Alternatives Considered

- Grace period or soft delete: needs a scheduled job and a new User state; rejected (D2).
- Deletion by support only: fails the in-app store requirement; rejected (D1).
- `DELETE /v1/users/me` with a JSON body: bodies on DELETE are unreliable with Android `HttpURLConnection`; rejected for `POST /v1/users/me/delete` (D11).

## Consequences

- Deleted data cannot be recovered; the confirmation screen must say so.
- A deleted User's email can be taken by anyone at once.
- Other devices find out only on their next server call, when they land on Log in.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created |
| 2026-12-05 | API shape and client decisions added (D11-D14) |
| 2026-12-06 | The "log out of all devices" out-of-scope mention no longer holds: see [ADR-0028](0028-device-list-and-remote-log-out.md) |
| 2026-12-06 | User deletion also deletes the profile photo, best effort: a storage failure is logged with ids only and never blocks the deletion ([ADR-0029](0029-user-profile.md) D14) |
| 2026-12-17 | User deletion also revokes the Strava connection, best effort: a UserDeletionHook reads it before the delete and revokes in the background; failures are logged with ids only and never block the deletion ([ADR-0037](0037-strava-integration.md) D29) |
