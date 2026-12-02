# 0021 - Email sending via SMTP, Mailjet in production, Mailpit in dev

**Status:** Accepted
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
- Config follows the fail-fast rule of [ADR-0008](0008-api-database-foundation-via-kysely.md) (D8): SMTP host, port and sender address are required; user and password are optional but both or neither. A missing or invalid setting stops the API at startup with a message naming it. The tracked example env file is pre-filled for Mailpit.
- Connections to a real provider are always encrypted (TLS), otherwise sending is refused; only a local catcher (Mailpit) may be unencrypted (D12).
- A failed send is returned to the calling feature with no automatic retry; a send gives up after 10 seconds; the failure is logged server-side without recipient, subject or content (D11).
- Details: the From address is a setting, with a Mailpit-friendly dev default, because the production domain is unknown (D9). A message holds one recipient, a subject and a plain-text body (D10). The success signal is a test that sends a real email to Mailpit and checks it arrived, skipped when Mailpit is not configured like the database suites, plus the API refusing to start on bad SMTP config (D6).

## Rationale

SMTP keeps the vendor swappable and Mailpit shows real emails locally without a provider account. Mailjet is already used on a sibling project. The in-memory fake follows the in-process test seam of [ADR-0008](0008-api-database-foundation-via-kysely.md), and failing fast on config matches `DATABASE_URL`. Mandatory TLS keeps SMTP credentials and message content out of clear text outside dev. Letting callers decide on failure avoids hidden retries and never hangs a request.

## Alternatives Considered

- Leave the production provider open until deployment (D1): replaced by naming Mailjet (D3).
- Ship sign-up verification in the same feature: rejected, it would make the PR large and untested on a proven path (D2).
- Provider HTTP API or SDK: rejected, generic SMTP keeps switching a config change.

## Consequences

- Sign-up stays unverified for now; the limit in [ADR-0010](0010-accounts-email-password-self-sign-up.md) remains until verification ships.
- A mailer adds an abuse and cost vector (sign-up spam sends emails), limited only by throttling ([ADR-0012](0012-login-and-sign-up-throttling.md)).
- Contributors need Mailpit running (via compose) to run the Mailpit delivery test.
- No retry, queue or bounce handling: delivery failures beyond the 10 second send are the caller's concern.

## History

| Date | Change |
|---|---|
| 2026-12-03 | Created |
