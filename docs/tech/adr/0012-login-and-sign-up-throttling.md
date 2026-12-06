# 0012 - Login and sign-up throttling

**Status:** Accepted
**Date:** 2026-11-28

## Context

Email and password log in invites brute force, and open self sign-up without email verification ([0010](0010-accounts-email-password-self-sign-up.md)) invites bulk user creation (D13).

## Decision

| Action | Limit | Block | Message |
|---|---|---|---|
| Log in | 5 failed attempts for one email within 15 minutes | 15 minutes, even with the right password | "Too many attempts, try again later" |
| Sign up | 10 per IP address per hour | until the hour passes | "Too many attempts, try again later" |

Thresholds are product values and can be adjusted later.

Implementation (D18, D26):

- Counted in memory in the API process, as sliding-window maps keyed by email (log in) and by IP (sign up). No rate-limit middleware exists in Hono.
- The IP is the connection IP seen by Bun (`getConnInfo` from `hono/bun`), or `CF-Connecting-IP` on Workers. `X-Forwarded-For` is ignored because it is spoofable without a trusted proxy.

## Rationale

A security floor that stops casual guessing and scripted mass sign-up without extra user steps.

## Consequences

- A person can be locked out of their own user for 15 minutes by someone else's failed attempts.
- Users behind a shared IP share the sign-up budget.
- Known limit: state resets on API restart and is not shared across instances. Revisit at the first multi-instance deployment (shortcut comment in code).
- Known limit: behind a proxy all clients share one IP (true in dev through the Vite proxy). Revisit at deployment.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
| 2026-11-28 | Added storage (in memory), IP source (connection IP) and known limits (D18, D26) |
| 2026-11-29 | Recorded the log-in rules: a successful log in resets the failure count (never during a block); a log in that errors is not counted; at most 5 log ins per email are in flight, extra concurrent attempts get 429. Known limit: an in-flight reservation that never settles has no expiry, revisit with a request timeout |
| 2026-11-29 | Wording: account becomes user (D38); log-in throttle lives in `SessionService` behind the identity context ([0016](0016-api-layering-by-bounded-context-and-versioned-routes.md), D39) |
| 2026-12-03 | New verification-code send limits (60 s cooldown, 5 sends per email per hour) and attempt cap live in [ADR-0022](0022-signup-email-verification-by-code.md); they share this ADR in-memory storage and known limits |
| 2026-12-04 | Password reset ([ADR-0024](0024-password-reset-by-emailed-code.md)) clears the failed log-in counter of the email on success and shares the verification send cap; same in-memory limits |
| 2026-12-05 | Deployment revisit triggered: the per-isolate in-memory limit is accepted for staging only and a shared store is decided before production, see [0027](0027-staging-on-cloudflare-workers.md) |
| 2026-12-05 | Client IP comes from `CF-Connecting-IP` on Workers, `getConnInfo` on Bun, see [0027](0027-staging-on-cloudflare-workers.md) |
| 2026-12-06 | The avatar upload limit (10 per hour per User, [ADR-0029](0029-user-profile.md)) reuses this in-memory mechanism and its per-isolate known limit |
