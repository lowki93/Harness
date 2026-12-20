# 0040 - Passkey second factor implementation

**Status:** Accepted
**Date:** 2026-12-19

## Context

[ADR-0039](0039-passkey-as-an-opt-in-second-factor.md) decides what the passkey second factor does for the User. This ADR records how it is built: the WebAuthn library, storage, the mobile handoff, and the API contracts. The `harness://` scheme and the browser-sheet pattern come from [ADR-0038](0038-strava-on-ios-and-android.md); the pending-step shape comes from [ADR-0014](0014-auth-mechanism-and-contract.md); the reset contract changes [ADR-0024](0024-password-reset-by-emailed-code.md). Workers run many isolates, so any state shared between requests lives in the database.

## Decision

| # | Decision |
|---|---|
| D24 | WebAuthn is verified with `@simplewebauthn/server` in the API and `@simplewebauthn/browser` in the web app (v14). A spike at the start of the first API task confirms it runs on Workers (`nodejs_compat`). |
| D25 | Migration 0009 adds three tables, all cascading from `users`. `user_passkeys`: unique credential id, public key, sign counter, transports, name, `created_at`, `last_used_at`. `second_factor_steps`: one row per User with hashed token, WebAuthn challenge, hashed email code, attempts capped at 5, 5-minute expiry, bound to `password_hash`, atomic consume like `email_verifications`. `passkey_registrations`: one row per User with the registration challenge and a 5-minute expiry. |
| D26 | Mobile handoff code: the app opens the web origin (iOS `ASWebAuthenticationSession`, Android `ACTION_VIEW`, as ADR-0038) with the second-factor token in the URL fragment. After the passkey, the page redirects to `harness://second-factor?code=...`. The app exchanges that code plus its own token for a session; the code alone is useless. |
| D27 | Password reset confirm returns `204 No Content` with no session for a User with passkeys; the three clients show "password changed, log in" and go to log in. Users without passkeys keep `200` with a session. |
| D28 | Log in for a User with passkeys returns `202 { secondFactorToken }`, key-discriminated like `verificationToken`. Routes under `/v1/auth/second-factor`: `passkey/options`, `passkey` (returns a session, or a `handoffCode` for mobile), `email-code` (sends a code), `email-code/verify`, `handoff` (code plus token for a session). |
| D29 | Passkey management under `/v1/passkeys` (moved off `/v1/users/me` on 2026-12-20): `GET` list (also feeds the mobile 2FA status), `POST registration-options { currentPassword }`, `POST { name, response }`, `DELETE /:id { currentPassword }`. |
| D30 | RP ID is the hostname of `APP_BASE_URL`; expected origin is its origin. Attestation `none`, `userVerification` preferred, `residentKey` preferred, `allowCredentials` is the User's passkeys. The sign counter is stored and updated but not enforced. Dev limit: mobile passkeys are only testable against staging. |

**Minor defaults**

- D31, test seams: API route-level tests with in-memory fakes and a `PasskeyVerifier` port (the SimpleWebAuthn adapter tested once with a recorded fixture); web uses a fake `navigator.credentials`; iOS and Android use ViewModel tests with the browser session behind a protocol/interface.
- D32, emails, logging, coordination: reuse the code email template if its copy is generic, else add `second-factor-code`; three new notice templates (ADR-0039 D13); log second-factor outcomes with the existing logger, no secrets; `feat/strava-mobile` also adds the `harness://` scheme, so whichever merges second rebases.

## Rationale

Hand-rolled CBOR/COSE and signature checks are a security risk and the repo has no WebAuthn library (D24). Challenges and attempt counts must survive across isolates, and the `email_verifications` pattern already covers atomic consume and expiry (D25). Binding the handoff code to a token held by the app defeats interception of the custom scheme, the limit accepted in ADR-0038 (D26). A `204` is the smallest contract change that enforces ADR-0039 D10 and avoids a union response schema (D27). The `202` pending step follows ADR-0014 (D28). One list endpoint serves web management and mobile status (D29). Reusing `APP_BASE_URL` needs no new config, and synced passkeys report a zero counter, so it cannot be enforced (D30).

## Alternatives Considered

- Hand-rolled WebAuthn verification (D24): security risk.
- Session cookie handed to the app through the scheme (D26): an intercepted redirect would yield a session.
- `200` with a union response for reset (D27): wider contract change on three clients.
- Enforcing the sign counter (D30): false rejections for synced passkeys.

## Consequences

- New dependency on SimpleWebAuthn in API and web; Workers compatibility is checked first.
- Log in and password reset contracts change for 2FA Users on API and all three clients.
- Mobile passkeys cannot be tried locally; staging is required.
- The second-merged of this work and `feat/strava-mobile` rebases over the shared `harness://` scheme.

## History

| Date | Change |
|---|---|
| 2026-12-19 | Created (technical decisions D24-D32 of work item `20261218-passkey-2fa`) |
| 2026-12-20 | D29 routes moved to `/v1/passkeys` (`GET`, `POST /registration-options`, `POST`, `DELETE /{id}`); `/v1/auth/second-factor/passkey*` unchanged; old paths answer 404, see [0014](0014-auth-mechanism-and-contract.md) |
