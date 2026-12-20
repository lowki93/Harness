# 0014 - Auth mechanism, schema and contract

**Status:** Accepted
**Date:** 2026-11-28

## Context

Sign up, log in and log out ([0010](0010-accounts-email-password-self-sign-up.md), [0013](0013-account-sessions-sliding-30-day-expiry.md)) need a token mechanism, a schema and an API contract on three clients (D17, D20, D23, D27, D28, D29).

## Decision

**Token (D17, D20).** Opaque token: 32 random bytes, base64url, stored only as a SHA-256 hash. Passwords hashed with PBKDF2-HMAC-SHA256 through WebCrypto (was `Bun.password` argon2id, see [0027](0027-staging-on-cloudflare-workers.md)).

**Carrying it (D17, D27).** Web: cookie `harness_session` set by the API, same origin through the `/api` proxy: `Path=/`, `HttpOnly`, `SameSite=Strict`, `Max-Age` 30 days renewed with the sliding expiry, `Secure` unless `COOKIE_SECURE=false` (Zod-parsed config, documented in the README for http dev). SameSite=Strict plus JSON bodies covers CSRF; no CORS. Mobile: `Authorization: Bearer`. One auth middleware accepts either. Log in and sign up set the cookie and also return the token in the body; web ignores it; iOS turns off URLSession cookie storage.

**Schema (D20, D29, D38, D41).** One migration: `users(id uuid pk, email text unique, password_hash, created_at)` with email stored trimmed and lower-cased; `user_sessions(id uuid pk, user_id fk on delete cascade, token_hash unique, created_at, last_used_at timestamptz)`. Expired when `last_used_at` is older than 30 days.

**Routes (D37), all under `/v1`; `/health` stays unversioned; code-first with a security scheme.**

| Route | Responses |
|---|---|
| `POST /v1/auth/sign-up` | 201, 400, 409, 429 |
| `POST /v1/auth/log-in` | 200, 400, 401, 429 |
| `POST /v1/auth/log-out` | 204, 401 |
| `GET /v1/users/me` | 200 `{email}`, 401 |

**Convention (amended 2026-12-20).** Session-derived resources are top-level per bounded context (`/v1/sessions`, `/v1/passkeys`, `/v1/notifications`, `/v1/events`, `/v1/strava`): identity comes from the session, no `users/me` segment. `/v1/users/me` is kept for attributes of the user only (profile, avatar, email, password, delete). Every such prefix is guarded by `requireSession`; no valid session answers 401 before any route.

**Error bodies (D28).** Always `{code}`: `session_expired` or `unauthenticated` (401), `invalid_input` (400), `email_taken` (409), `too_many_attempts` (429). Clients map codes to copy; only `session_expired` shows the expired message. Web and mobile error types carry the decoded code.

**Test seams (D39).** Services are tested with in-memory repositories and a fake clock; routes in-process through `createApp(deps)`. The Kysely repositories have an integration test that runs only when `DATABASE_URL` is set; api CI sets it after migrate. Clients keep existing seams (fetch stub, `HTTPSession` / `HttpSession` mocks) plus repository mocks for view models.

## Rationale

A JS-readable token in localStorage could be exfiltrated by XSS, hence the HttpOnly cookie on web. Server-side revocation needs state anyway, so opaque tokens cost nothing extra. Hashing tokens limits the impact of a database leak.

## Alternatives Considered

JWT: rejected, revocation on log out needs server state anyway.

## Consequences

- Each authenticated call reads the database; writes are limited to once a day per session.
- Behind a proxy without HTTPS in dev, `COOKIE_SECURE=false` is required.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
| 2026-11-29 | Routes moved under `/v1` with auth/users names (D37); tables renamed users and user_sessions with user_id, migration 0001 edited in place (D38, D41); test seams per D39, see [0016](0016-api-layering-by-bounded-context-and-versioned-routes.md) |
| 2026-12-03 | Sign-up email verification, see [0022](0022-signup-email-verification-by-code.md) (D24, D25): sign-up 201 and log in 202 return `{verificationToken, email}` with no session; new `POST /v1/auth/verify` (200 session + cookie, 400 `incorrect_code`, 400 `code_expired`) and `POST /v1/auth/verification/resend` (204, 429); stale token 401 `unauthenticated`; migration 0002 adds `users.email_verified_at` and `email_verifications` (D23) |
| 2026-12-05 | Password hashing is now PBKDF2 via WebCrypto instead of `Bun.password` argon2id, see [0027](0027-staging-on-cloudflare-workers.md) |
| 2026-12-17 | Strava routes live under `/v1/strava/*` with their own `requireSession` registration, a deliberate deviation from the `/v1/users/me/*` convention, see [0037](0037-strava-integration.md) (D30) |
| 2026-12-18 | Log in for a User with passkey 2FA returns no session after the password, only a pending second-factor step; contract shape decided in the plan ([ADR-0039](0039-passkey-as-an-opt-in-second-factor.md) D14) |
| 2026-12-19 | Log in for a User with passkeys returns `202 { secondFactorToken }` and routes under `/v1/auth/second-factor`, see [0040](0040-passkey-second-factor-implementation.md) (D28) |
| 2026-12-20 | Convention reversed: top-level session-derived resources are the rule and `/v1/users/me/*` is only for user attributes; sessions, passkeys, notifications, push registration and the events stream moved off it (hard switch, old paths answer 404, no aliases), see [0028](0028-device-list-and-remote-log-out.md), [0030](0030-live-profile-updates-over-sse.md), [0034](0034-notifications-backend-context-data-api-and-fcm-delivery.md), [0040](0040-passkey-second-factor-implementation.md) |
| 2026-12-20 | `requireSession` is mounted per prefix by the owning context: identity on `/v1/sessions/*`, `/v1/passkeys/*`, `/v1/events` and `/v1/users/me/*`; notifications and Strava receive it as a parameter (D10) |
