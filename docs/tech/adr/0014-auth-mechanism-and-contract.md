# 0014 - Auth mechanism, schema and contract

**Status:** Accepted
**Date:** 2026-11-28

## Context

Sign up, log in and log out ([0010](0010-accounts-email-password-self-sign-up.md), [0013](0013-account-sessions-sliding-30-day-expiry.md)) need a token mechanism, a schema and an API contract on three clients (D17, D20, D23, D27, D28, D29).

## Decision

**Token (D17, D20).** Opaque token: 32 random bytes, base64url, stored only as a SHA-256 hash. Passwords hashed with `Bun.password` (argon2id).

**Carrying it (D17, D27).** Web: cookie `harness_session` set by the API, same origin through the `/api` proxy: `Path=/`, `HttpOnly`, `SameSite=Strict`, `Max-Age` 30 days renewed with the sliding expiry, `Secure` unless `COOKIE_SECURE=false` (Zod-parsed config, documented in the README for http dev). SameSite=Strict plus JSON bodies covers CSRF; no CORS. Mobile: `Authorization: Bearer`. One auth middleware accepts either. Log in and sign up set the cookie and also return the token in the body; web ignores it; iOS turns off URLSession cookie storage.

**Schema (D20, D29).** One migration: `accounts(id uuid pk, email text unique, password_hash, created_at)` with email stored trimmed and lower-cased; `account_sessions(id uuid pk, account_id fk on delete cascade, token_hash unique, created_at, last_used_at timestamptz)`. Expired when `last_used_at` is older than 30 days.

**Routes (D20), code-first with a security scheme.**

| Route | Responses |
|---|---|
| `POST /accounts` | 201, 400, 409, 429 |
| `POST /sessions` | 200, 400, 401, 429 |
| `DELETE /sessions/current` | 204, 401 |
| `GET /me` | 200 `{email}`, 401 |

**Error bodies (D28).** Always `{code}`: `session_expired` or `unauthenticated` (401), `invalid_input` (400), `email_taken` (409), `too_many_attempts` (429). Clients map codes to copy; only `session_expired` shows the expired message. Web and mobile error types carry the decoded code.

**Test seams (D23).** `createApp(deps)` takes an `AccountStore` interface and a clock; tests use an in-memory fake. The Kysely `AccountStore` has an integration test that runs only when `DATABASE_URL` is set; api CI sets it after migrate. Clients keep existing seams (fetch stub, `HTTPSession` / `HttpSession` mocks) plus repository mocks for view models.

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
