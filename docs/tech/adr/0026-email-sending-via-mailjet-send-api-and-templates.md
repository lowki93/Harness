# 0026 - Email sending via the Mailjet Send API and hosted templates

**Status:** Accepted
**Date:** 2026-12-05

## Context

[ADR-0021](0021-email-sending-via-smtp-and-mailpit.md) sends email over generic SMTP (Mailjet relay in production, Mailpit in dev) with the content written in code. Six emails now exist: sign-up code ([ADR-0022](0022-signup-email-verification-by-code.md)), email-change code and email changed ([ADR-0023](0023-edit-email-and-password.md)), password reset code and password changed ([ADR-0024](0024-password-reset-by-emailed-code.md)), account deleted ([ADR-0025](0025-user-deletion.md)). The work item `mailjet-email` moves them to Mailjet-hosted templates, which retires SMTP in production and Mailpit.

## Decision

Retained from ADR-0021:

- The Mailer port lives in the shared kernel `src/shared/` and never throws. Its result is ok, or failed with a reason of rejected, unreachable or timeout.
- Config is validated at API start and a bad setting stops the API with a message naming it.
- A send gives up after 10 seconds, with no retry and no queue. The request never waits for the email result and the user never sees a send error.
- A failed send is logged as `mail_send_failed` with the reason and the provider error code only.
- Tests use an in-memory fake. CI never sends a real email.

New decisions (D ids from the `mailjet-email` work item `decisions.md`):

- **Send API and templates (D1).** Emails go through the Mailjet Send API, with HTML templates hosted and edited in Mailjet, without a deploy. This supersedes ADR-0021's SMTP choice. The client (SDK or plain HTTP) is decided in the plan.
- **All six emails (D2).** All six move at once, so one sending path remains.
- **Content (D4).** One Mailjet template per email (sign-up and email-change codes stay separate), with the same English wording as today, an HTML layout and a text part. The template owns the subject. The API sends only variables: `code` and `expiresInMinutes` for the three code emails, and the moment already formatted in UTC (`2026-01-01 00:00 UTC`) for the three notices.
- **Failure mapping (D6).** A Mailjet refusal (error status, invalid template or variable, 4xx) is rejected. A 5xx or network error is unreachable. An exceeded deadline is timeout. The log never holds the recipient, the code, the variables or the API key.
- **Fail-fast config (D7).** The API refuses to start when the Mailjet API key and secret, the sender or any of the six template ids is missing or invalid, naming the variable.
- **Outside a deployed environment (D8).** With `NODE_ENV` unset or `development`, the API never calls Mailjet: it logs the template and its variables to the console, where the code is readable. Any other `NODE_ENV` value calls Mailjet, and only then are the Mailjet settings required at start. Mailpit is removed from `compose.yaml` and the dev config. The README states that deployments set `NODE_ENV=production`.
- **Sender (D5).** Address and name come from an environment variable in the `Name <address>` format of ADR-0021. The address must be validated in Mailjet.
- **Pre-deploy check (D9).** An opt-in command sends the six emails in Mailjet SandboxMode (template and variables validated, nothing delivered) using keys and template ids from `.env.local`. It is never run in CI.

## Rationale

Templates are native to the Send API (variables, JSON error status, sandbox mode), content becomes editable without a deploy, and the API only knows variables. Logging in dev gives a single content source with no extra container. The sibling project api-sample-back already uses this path. The Mailer contract is unchanged, so features and their tests do not move.

## Alternatives Considered

- Keep the SMTP relay: rejected, templates are native to the Send API and less tooled over SMTP (D1).
- Templates over SMTP with `X-MJ-TemplateID` headers: rejected for the same reason.
- HTML in code: rejected, every wording change would need a deploy and a PR.
- Mailjet SandboxMode in dev: rejected, it delivers nothing and needs keys; kept only as the opt-in check (D9).
- Keep Mailpit: rejected, with no SMTP it would show a different content than Mailjet, so two sources of content (D8).

## Consequences

- Out of scope (D3): bounce and complaint webhooks, retries and queue, email translation, contact lists, statistics. Revisit when volume or support needs it.
- No production or staging exists yet, so real delivery is first verified at the first deploy. The opt-in sandbox check (D9) catches a wrong template id or variable before then.
- A deployment without `NODE_ENV` logs the email instead of sending it.
- Email content lives in Mailjet and is not reviewed in PRs.
- Contributors no longer need Mailpit; the dev code is read in the API console.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created; supersedes [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md) |
