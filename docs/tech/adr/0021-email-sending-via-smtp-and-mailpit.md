# 0021 - Email sending via SMTP, Mailjet in production, Mailpit in dev

**Status:** Superseded by [0026](0026-email-sending-via-mailjet-send-api-and-templates.md)
**Date:** 2026-12-03

## Context

No part of Harness can send email ([ADR-0010](0010-accounts-email-password-self-sign-up.md) left sign-up unverified because no email infrastructure existed). The work item `email-provider` (D2-D12) adds the sending path on its own, before any feature uses it, so a later feature such as sign-up verification builds on a proven path. Local PostgreSQL already runs from `compose.yaml` and the API keeps its tests in-process ([ADR-0008](0008-api-database-foundation-via-kysely.md)).

## Decision

- Scope is infrastructure only: a mailer port, an SMTP adapter, a test fake, validated config and a local mail catcher. No email is sent to users yet; sign-up verification is the next feature and first consumer (D2). Accepted known limit: no feature sends email until it ships, and it is revisited there (D7).
- Out of scope: any user-facing email (verification, welcome, reset), HTML templates and branding, queue and retries, bounce and complaint webhooks, deployment and production secrets wiring (D4).
- The production provider is Mailjet, through its SMTP relay. The API speaks generic SMTP, so switching provider is a configuration change (D3, which supersedes the earlier D1 choice of leaving the provider open).
- Per environment (D5):
  - Dev: Mailpit in `compose.yaml`, with its web UI on port 8025, started together with PostgreSQL by the existing setup and database targets.
  - Automated tests: an in-memory fake that records messages.
  - CI: never sends a real email.
- Config follows the fail-fast rule of [ADR-0008](0008-api-database-foundation-via-kysely.md) (D8): SMTP host, port and sender address are required; user and password are optional but both or neither. A missing or invalid setting stops the API at startup with a message naming it. The tracked dev env file is pre-filled for Mailpit.
- Connections to a real provider are always encrypted (TLS), otherwise sending is refused; only a local catcher (Mailpit) may be unencrypted (D12).
- A failed send is returned to the calling feature with no automatic retry; a send gives up after 10 seconds; the failure is logged server-side without recipient, subject or content (D11).
- SMTP library: nodemailer, pinned exactly, with its types as a dev dependency. Bun has no SMTP client (D13).
- The mailer lives in the shared kernel `src/shared/`, because sending email belongs to no bounded context ([ADR-0016](0016-api-layering-by-bounded-context-and-versioned-routes.md)). A Mailer port offers a send operation taking a recipient, a subject and a text body, and returns a result: ok, or failed with a reason of rejected, unreachable or timeout. It never throws (D14).
- SMTP settings are read by a separate `parseMailConfig`, called only at API startup. Migrations keep `parseConfig` and need no SMTP settings, since `scripts/migrate.ts` and the CI migration run with `DATABASE_URL` only (D15).
- TLS is enforced without an extra setting: port 465 uses implicit TLS, any other port requires STARTTLS, and only a loopback host (localhost, 127.0.0.1, ::1) may connect in clear text. There is no SMTP_SECURE flag to misconfigure (D16, enforcing D12).
- A failed send is logged as a `mail_send_failed` event carrying the reason and, when present, the SMTP response code, never the raw error message, because SMTP errors often contain the recipient address. A test checks it (D18).
- Mailpit runs from `compose.yaml` as a pinned `axllent/mailpit` image exposing SMTP on port 1025 and the UI on port 8025, with a healthcheck. The existing `docker compose up -d --wait` flow behind the setup and database targets already starts it, so the Makefile does not change; CI does not use it (D21).
- Test seams (D22):
  - Config table tests in `config.test.ts`.
  - A Mailer contract suite run against the in-memory fake and against the SMTP adapter with Mailpit (read through Mailpit's HTTP API), skipped when `MAILPIT_URL` is unset.
  - Adapter failure tests (unreachable, silent server timeout, TLS refused) against a small local TCP server started by the test, so nothing leaves the machine.
- Minor choices: the mailer is not wired into `createApp` yet; the sign-up verification feature wires it when it consumes it (D17). The 10 second limit is an overall deadline around the send, adjustable in code but not through an env var so the timeout test runs in milliseconds, because nodemailer's connection, greeting and socket timeouts add up past 10 seconds (D19). The variables are SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and SMTP_FROM; the tracked dev env file (apps/api/.env.development) is pre-filled for Mailpit (localhost, 1025, no credentials, `Harness <no-reply@harness.local>`) and the README documents them with the Mailjet example (in-v3.mailjet.com:587, API key as user, secret as password) (D20).
- Details: the From address is a setting, with a Mailpit-friendly dev default, because the production domain is unknown (D9). A message holds one recipient, a subject and a plain-text body (D10). The success signal is a test that sends a real email to Mailpit and checks it arrived, skipped when Mailpit is not configured like the database suites, plus the API refusing to start on bad SMTP config (D6).

## Rationale

SMTP keeps the vendor swappable and Mailpit shows real emails locally without a provider account. Mailjet is already used on a sibling project. The in-memory fake follows the in-process test seam of [ADR-0008](0008-api-database-foundation-via-kysely.md), and failing fast on config matches `DATABASE_URL`. Mandatory TLS keeps SMTP credentials and message content out of clear text outside dev. Letting callers decide on failure avoids hidden retries and never hangs a request.

## Alternatives Considered

- Leave the production provider open until deployment (D1): replaced by naming Mailjet (D3).
- Ship sign-up verification in the same feature: rejected, it would make the PR large and untested on a proven path (D2).
- Provider HTTP API or SDK: rejected, generic SMTP keeps switching a config change.
- Mailjet HTTP API via `fetch`: rejected. It needs zero dependency, but it means two adapters (one for Mailpit in dev, one for Mailjet) and leaves the production path untested locally (D13).
- A hand-written SMTP client over sockets: rejected, Bun has no SMTP client and a custom one is large and risky around TLS (D13).

## Consequences

- Sign-up stays unverified for now; the limit in [ADR-0010](0010-accounts-email-password-self-sign-up.md) remains until verification ships.
- A mailer adds an abuse and cost vector (sign-up spam sends emails), limited only by throttling ([ADR-0012](0012-login-and-sign-up-throttling.md)).
- Contributors need Mailpit running (via compose) to run the Mailpit delivery test.
- No retry, queue or bounce handling: delivery failures beyond the 10 second send are the caller's concern.

## History

| Date | Change |
|---|---|
| 2026-12-03 | Created |
| 2026-12-03 | Refined with the implementation decisions of the plan |
| 2026-12-03 | The Mailpit values moved from apps/api/.env.example to the tracked apps/api/.env.development (ADR-0008 History) |
| 2026-12-03 | [ADR-0022](0022-signup-email-verification-by-code.md) (sign-up email verification) is the first consumer of the mailer |
| 2026-12-04 | Password reset ([ADR-0024](0024-password-reset-by-emailed-code.md)) is a user-facing email consumer; the "reset" out-of-scope mention no longer holds |
| 2026-12-05 | Superseded by [ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md): Mailjet Send API and hosted templates replace SMTP and Mailpit |
