# 0022 - Sign-up email verification by code

**Status:** Accepted
**Date:** 2026-12-03

## Context

[ADR-0010](0010-accounts-email-password-self-sign-up.md) left sign-up unverified because no email existed, so anyone can create a user with an email they do not own. [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md) added the sending path and named verification its first consumer. The work item `signup-email-verification` (D1) closes that risk and gives later features (password reset, email change) an email they can trust. Product and functional behaviour is settled here; the technical design is in the Technical design section below.

## Decision

- An unverified user holds no session and can reach nothing. Sign-up no longer signs the person in; log in of an unverified user is refused (D2). Sessions exist for verified users only, so no verified check is needed in the session middleware and `GET /v1/users/me` is unchanged (D12).
- The person proves ownership with a 6-digit code sent by email and typed into a code screen on web, iOS and Android, with one-time-code autofill where the platform offers it. No link originally (D6); the email now also carries a button that prefills the code, see [ADR-0031](0031-code-emails-carry-a-link-that-prefills-the-code.md). The email is plain text, English, subject "Your Harness verification code", with the code, its 15 minute validity and an ignore-if-not-you line (D14).
- Sign-up succeeds even if the send fails: the user is created unverified and lands on the code screen, where Resend code is the fallback. No send error is shown, since a timeout (ADR-0021) is unknown, not failed (D7).
- Log in of an unverified user: right password is refused, a new code is sent (within the send limits) and the client shows the code screen; wrong password gives the usual "Incorrect email or password", so the unverified state is never disclosed without the password (D8).
- Sign-up with an email held by an unverified user replaces it: new password, earlier codes void, new code sent. Only whoever set the current password can complete verification. An email held by a verified user still gets 409 `email_taken` (D9).
- Code rules: 6 digits, valid 15 minutes, one active code per user (a new code voids the previous one), 5 wrong attempts burn the code and a new one must be requested (D10). A verification token that is stale, because a later sign-up replaced it or the user is already verified, is answered 401 `unauthenticated` and the client returns to log in (D25, which supersedes D17).
- Send limits: Resend code disabled for 60 s after each send with a countdown; at most 5 sends per email per hour across sign-up, log in and resend; beyond that the existing "Too many attempts, try again later" (D11).
- A correct code verifies the user for good and opens a session at once, landing on the signed-in screen (D12).
- Existing users are marked verified by the migration, since only dev users exist (D3).
- The check-your-email screen (six digit boxes over one hidden labelled input, Verify gated per [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md), Resend countdown, Back to log in) follows D18, which supersedes D13; accessibility follows the existing auth screens (D15). Leaving the screen returns to log in, which sends a new code (D8).
- Known limits: send and attempt counters are in memory per API instance like [ADR-0012](0012-login-and-sign-up-throttling.md), reset on restart; revisit when the API runs on several instances. Sign-up still discloses that a verified email exists (409), the trade-off of ADR-0010 (D16).
- Out of scope: email change (paused work item 20261202-edit-email-password), password reset, HTML emails and branding, queue and retries, bounce and complaint handling, production deployment and real domain, analytics (D4).
- Success signal: in dev the email lands in Mailpit, the code verifies the user, then log in succeeds; in tests an unverified user cannot log in (D5).
- Technical design: see the section below (D19-D31).

## Technical design

**Verification token (D19).** Sign-up and log in of an unverified user return an opaque `verificationToken` (`randomBytes(32)` base64url, only its sha256 stored) instead of a session. Clients keep it in memory only and send it with the code and for resend. A new sign-up or unverified log in issues a new token and voids the previous one. Verify never receives the email.

**Data model (D23).** Migration 0002:

- `users.email_verified_at` timestamptz null (non-null means verified), backfilled to `now()` for existing users.
- `email_verifications`, one row per unverified user: `user_id` primary key references `users` on delete cascade, `token_hash` unique, `code_hash`, `password_hash` (the user's password hash when the row was issued), `expires_at`, `attempts`.
- A new token replaces the row of the user (upsert by `user_id`); a resend replaces the code in place by token; a successful verify deletes the row.
- The code comes from `crypto.randomInt`, is stored as sha256 and compared in constant time.

**Contract (D24, D25).** Detail of the ADR-0014 changes:

| Route | Result |
|---|---|
| `POST /v1/auth/sign-up` | 201 `{verificationToken, email}`, no cookie and no session token; 400, 409 unchanged |
| `POST /v1/auth/log-in` | 200 `SessionResponse` when verified; 202 `{verificationToken, email}` for an unverified user with the right password; rest unchanged |
| `POST /v1/auth/verify` `{verificationToken, code}` | 200 `SessionResponse` + cookie; 400 `incorrect_code`; 400 `code_expired` (expired or burnt) |
| `POST /v1/auth/verification/resend` `{verificationToken}` | 204; 429 `too_many_attempts` |

- Hourly send cap reached at sign-up or log in: 429 `too_many_attempts`, and the user is neither created nor replaced.
- A stale token on verify or resend: 401 `unauthenticated`; the client returns to log in.
- New error codes: `incorrect_code`, `code_expired`. A 2xx keeps error bodies as `{code}` only.

**Sending (D20).** The service starts the send without awaiting it; the mailer never throws and logs `mail_send_failed` itself. Known limit: an API restart during a send loses that email and the user resends; revisit with a queue.

**Throttling (D21).** Server: at most 5 sends per email per hour across sign-up, log in and resend, with the existing in-memory `createThrottle`. Client: the 60 s resend cooldown, not re-checked by the server. Wrong attempts are counted in the code's database row, so they survive restarts.

**API code split (D27).**

- New `identity/services/verification-service`: issue token and code, write the row, fire-and-forget send; verify; resend.
- New `EmailVerificationRepository` port, Kysely adapter, in-memory fake in the shared fake state, and contract suite.
- `UserRepository` gains `findById` and `replaceUnverifiedPassword`; verified is set only by `consumeAndVerify`.
- The mailer is injected into `createApp` and `registerIdentity`; `index.ts` builds `createSmtpMailer`; stubs in `generate-openapi.ts`.

**Concurrency (D29).** A concurrent sign-up on the same email hits the unique constraint and returns 409 `email_taken`; a retry goes through the unverified-replace path. Verification avoids transactions: every race is closed by a single-statement guard, which deviates from the plain "no transaction, retry" of D29 only in adding guards, not transactions.

- Atomic attempt reservation: `consumeAttempt` is one `update ... where attempts < cap and expires_at > now returning`, so parallel guesses cannot share a count.
- Single-statement consume-and-verify: one statement deletes the row and marks the user verified only `where token_hash = $1 and code_hash = $2 and password_hash = (select password_hash from users where id = user_id)`, and is bound to the code that was compared and to the password the row was issued for. Only one caller wins; a resend between compare and consume, or a re-sign-up or log in that replaced the password, makes the row stale and answers 401 (D25).
- Issue binds the password: the row stores the `password_hash` the caller read, and the upsert writes only `where users.password_hash` still equals it, so an issue for a replaced password is dropped and cannot clobber the newer token.
- Resend in place: `update ... set code_hash, expires_at, attempts = 0 where token_hash = $1 and password_hash = current returning`; no row updated means 401 and no send. Resend never upserts, so it cannot bring back a superseded token.
- Cancel-before-replace: a re-sign-up deletes the pending row before it replaces the password, so an old code cannot verify the account under the new password in between.

**Clients (D26, D30).**

- Pending verification (email and token) lives in memory only: web in the session context, never localStorage, with a `/verify` route; iOS and Android in `AuthRepository` with a `checkEmail` route. A refresh or app kill returns to log in.
- Web discriminates the two response shapes by key (`token` vs `verificationToken`); iOS and Android by status 200 vs 202. The repository result is an enum `signedIn | verificationRequired(email)`.

**Observability (D28).** `auth_verification_sent {user_id}`, `auth_verification_succeeded {user_id}`, `auth_verification_failed {user_id, reason: incorrect|expired}`, `auth_throttled {action: verification_send}`. Ids only; never email, code or token.

**Tests (D22).** Existing seams: API route tests on `createApp` with in-memory repositories and the in-memory mailer, reading the code from the received email; a contract suite for the new repository on the fake and on Postgres; client page and ViewModel tests with the existing mocks and an injected clock for the countdown.

## Rationale

A flag or banner alone leaves the email-squatting risk open, and a grace period adds complexity nobody needs today, so unverified users lose everything signed in. A code works the same on the three clients with no public web URL, no deep links and no cookie SameSite issue, and keeps the person in the app. Replacing unverified users frees squatted emails, and binding verification to the current password stops a re-sign-up race from taking a user over. Short validity plus the attempt cap make guessing 6 digits impractical, and the send limits cap the abuse and cost vector ADR-0021 flagged. Keeping sessions for verified users only removes any verified check elsewhere.

## Alternatives Considered

- Verification link (a link that verifies by itself): rejected, it needs a public web URL, deep links on mobile and runs into SameSite=Strict cookie issues (D6).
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
| 2026-12-03 | Added Technical design (D19-D31): verification token, data model, contract, throttling, code split, logs; stale token answers 401 per D25 (supersedes D17) |
| 2026-12-03 | Verification avoids transactions through single-statement guards: rows bound to the code and to the issuing password (`password_hash`), consume-and-verify checks both, resend replaces the code in place by token, issue writes only while the password is current; D29 deviation noted |
| 2026-12-04 | Email change is now covered by [ADR-0023](0023-edit-email-and-password.md); the paused work item named in Out of scope is no longer paused |
| 2026-12-04 | Password reset is now decided in [ADR-0024](0024-password-reset-by-emailed-code.md); the "password reset" out-of-scope mention no longer holds. A reset request replaces the active code of the User |
| 2026-12-05 | Email now goes through the Mailjet Send API ([ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md)); sign-up email, the Mailpit and SMTP mentions no longer holds: dev logs the email, failures are `mail_send_failed` |
| 2026-12-08 | D6 partly reversed: the email also carries a link that opens the code screen with the code prefilled; it never verifies by itself and the verification link stays rejected ([ADR-0031](0031-code-emails-carry-a-link-that-prefills-the-code.md)) |
| 2026-12-18 | Log in for a User with a passkey second factor: email verification stays first, the second-factor step follows ([ADR-0039](0039-passkey-as-an-opt-in-second-factor.md)) |
