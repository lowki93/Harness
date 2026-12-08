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
- CI never sends a real email. The in-memory fake is replaced by a recording mailer and an injected fake SDK client (D20, D21).

New decisions (D ids from the `mailjet-email` work item `decisions.md`):

- **Send API and templates (D1).** Emails go through the Mailjet Send API, with HTML templates hosted in Mailjet. This supersedes ADR-0021's SMTP choice.
- **All six emails (D2).** All six move at once, so one sending path remains.
- **Content (D4, D10).** One Mailjet template per email (sign-up and email-change codes stay separate), with the same English wording as today, an HTML layout and a text part. The template owns the subject. The content (subject, HTML, text part, variables) lives in the repository and is reviewed in PRs; the repository is the source of truth, so edits made in the Mailjet editor are overwritten by the next push (D10, which supersedes D4's "edited in Mailjet without a deploy"). The API sends only variables: `code` and `expiresInMinutes` for the three code emails, and the moment already formatted in UTC (`2026-01-01 00:00 UTC`) for the three notices.
- **Client (D16).** The official `node-mailjet` SDK (latest 6.x, pinned exactly), used by the template commands only; the API adapter sends through `fetch` ([0027](0027-staging-on-cloudflare-workers.md)). `nodemailer` and `@types/nodemailer` are removed. Its timeout is 10 s. The adapter takes an injected client, which is the test seam (D21): node-mailjet hardcodes https and its axios proxy is ignored under Bun, so a local fake server or configurable host is not possible. Plain `fetch` was rejected for consistency with api-sample-back. Accepted cost: `axios`, `url-join` and `json-bigint` as dependencies, and Bun support is undocumented (verified in the first task).
- **Mailer port (D13).** `MailMessage` is `{to, template, variables}`: `template` is one of six keys, `variables` a string record. The six domain builders return that shape and services do not change. `src/index.ts` picks the adapter at API start: `createMailjetMailer` (deployed) or `createConsoleMailer` (development, logs template and variables). Logging the code in development is a deliberate dev-only exception to the rule of never logging a code. `createApp` and `generate-openapi` are unchanged.
- **Failure mapping (D6).** A Mailjet refusal (error status, invalid template or variable, 4xx) is rejected. A 5xx or network error is unreachable. An exceeded deadline is timeout. The log never holds the recipient, the code, the variables or the API key.
- **Response mapping (D14).** No retry. A failed send logs `mail_send_failed` with `{reason, mailjet_status (HTTP), mailjet_error_code}` only. An accepted send logs `mail_sent` with `{template, mailjet_message_id, mailjet_message_uuid}`, never the recipient, so a send can be found in Mailjet from the API logs; the message id is read from the raw response text because it exceeds JavaScript's safe integers.

  | Mailjet outcome | Result |
  |---|---|
  | 200 and `Messages[0].Status` success | ok |
  | 400–428 or `Status` error | rejected |
  | 429, 5xx or network error | unreachable |
  | Abort at 10 s | timeout |

- **Environment variables (D15).** Required unless `NODE_ENV=development`. The template ids are not variables (D20). `SMTP_*` are removed and `.env.development` holds no mail variable.

  | Variable | Content |
  |---|---|
  | `MAILJET_API_KEY`, `MAILJET_API_SECRET` | API credentials |
  | `MAIL_FROM` | `address` (sender name defaults to "Harness") or `Name <address>`, replaces `SMTP_FROM` |

  The six template ids are not variables: they are constants in `apps/api/src/shared/mailjet-template-ids.ts` (D20 of [ADR-0027](0027-staging-on-cloudflare-workers.md)).

- **Fail-fast config (D7).** The API refuses to start when the Mailjet API key, secret or sender is missing or invalid, naming the variable.
- **Console only in development (D8, D23).** Only with `NODE_ENV=development` (set by `bun run dev` and `make dev`) does the API skip Mailjet and log the template and its variables to the console, where the code is readable. Any other or unset `NODE_ENV` uses Mailjet, and the Mailjet settings are then required at start. This prevents a deployment without `NODE_ENV` from logging live codes, which would let anyone reading the logs take over accounts; it now fails fast at start. Mailpit is removed from `compose.yaml` and the dev config. The README states that deployments set `NODE_ENV=production`.
- **Environment and main guard (D24).** The Mailjet secrets are environment-scoped secrets of a GitHub environment `mailjet`, restricted to the `main` branch. The workflow job has `environment: mailjet` and `if: github.ref == 'refs/heads/main'`, so a manual dispatch from another branch cannot push unreviewed templates to live Mailjet.
- **Sender (D5).** Address and name come from an environment variable, `address` or `Name <address>` (ADR-0021); a bare address or a blank name is sent with the name "Harness" (D25). The address must be validated in Mailjet.
- **Visual identity (D11).** The emails use the web app's identity: light background, accent `#0f6e56`, an "H_" text monogram, the code in a large monospace box, system font, no hosted image. Layout is email-client safe and readable without images.
- **Template files (D17).** `apps/api/mail-templates/<key>/` holds `subject.txt`, `body.html` and `body.txt`, for keys `signup-code`, `password-reset-code`, `email-change-code`, `password-changed`, `email-changed`, `account-deleted`. Variables are `{{var:code}}`, `{{var:expiresInMinutes}}`, `{{var:changedAt}}`, `{{var:deletedAt}}`. The Mailjet template name is `harness-<key>`. No template engine in the repository.
- **Push to Mailjet (D12).** A command creates or updates each of the six templates in Mailjet by name and prints their ids. A GitHub Action runs it on every push to main that touches the templates and on manual dispatch, with the Mailjet keys as GitHub secrets. It never sends an email.
- **Commands (D18).** One script `apps/api/scripts/mail-templates.ts`, two package scripts. `mail-templates:push` lists Mailjet templates, creates missing ones by name, rewrites subject, HTML and text, and prints name to id. `mail-templates:check` sends the six template ids from the environment in SandboxMode to the `MAIL_FROM` address with sample variables and prints one result per template. Both exit non-zero on any failure.
- **Workflow (D19).** `.github/workflows/mail-templates.yml` runs on push to main (paths: `apps/api/mail-templates/**`, the script, the workflow) and `workflow_dispatch`, never on `pull_request`. Actions are pinned by SHA, permissions are `contents: read`, and `MAILJET_API_KEY` and `MAILJET_API_SECRET` go to one step. It runs only `mail-templates:push`: never check, never sends.
- **Test seams (D20, D21).** The Mailjet adapter is tested with an injected fake SDK client (`tests/shared/fakes/fake-mailjet-client.ts`): ok, 400–428 or `Status` error as rejected, 5xx or network as unreachable, slow as timeout, no retry, log without personal data. Identity tests assert template and variables through the recording mailer. Config has unit tests. A test checks that each template folder exists and uses only its own variables. Deleted: the SMTP mailer and its test, the mailer contract suite, the in-memory fake and Mailpit.
- **Pre-deploy check (D9).** An opt-in command sends the six emails in Mailjet SandboxMode (template and variables validated, nothing delivered) using keys and template ids from `.env.local`. It is never run in CI.

## Rationale

Templates are native to the Send API (variables, JSON error status, sandbox mode), content is reviewed in PRs and Mailjet stays aligned with main, and the API only knows variables. Logging in dev gives a single content source with no extra container. The sibling project api-sample-back already uses this path. The Mailer contract is unchanged, so features and their tests do not move.

## Alternatives Considered

- Keep the SMTP relay: rejected, templates are native to the Send API and less tooled over SMTP (D1).
- Templates over SMTP with `X-MJ-TemplateID` headers: rejected for the same reason.
- HTML in code: rejected, every wording change would need a deploy and a PR.
- Templates edited only in Mailjet: rejected, content would not be reviewed in PRs and could drift from the repository (D10).
- Push by hand only: rejected, Mailjet could drift from main; the Action keeps it aligned (D12).
- Mailjet SandboxMode in dev: rejected, it delivers nothing and needs keys; kept only as the opt-in check (D9).
- Keep Mailpit: rejected, with no SMTP it would show a different content than Mailjet, so two sources of content (D8).

## Consequences

- Out of scope (D3): bounce and complaint webhooks, retries and queue, email translation, contact lists, statistics. Revisit when volume or support needs it.
- No production or staging exists yet, so real delivery is first verified at the first deploy. The opt-in sandbox check (D9) catches a wrong template id or variable before then.
- Template ids are copied from the push command output into the API environment. They stay stable because templates are updated in place by name.
- CI pushes templates but never sends email.
- Contributors no longer need Mailpit; the dev code is read in the API console.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created; supersedes [ADR-0021](0021-email-sending-via-smtp-and-mailpit.md) |
| 2026-12-05 | Templates authored in the repository and pushed to Mailjet by a command and a GitHub Action; app visual identity (D10-D12) |
| 2026-12-05 | D13-D20 tech decisions: SDK client, port shape, response mapping, env vars, template files, commands, workflow, test seams |
| 2026-12-05 | Review fixes: D21, D23, D24 |
| 2026-12-05 | A bare `MAIL_FROM` address is sent with the sender name "Harness" (D25) |
| 2026-12-05 | First real delivery happens on staging, see [0027](0027-staging-on-cloudflare-workers.md) |
| 2026-12-05 | The API sends through `fetch` on the v3.1 send endpoint; `node-mailjet` remains only for the templates script, see [0027](0027-staging-on-cloudflare-workers.md) |
| 2026-12-05 | The six template ids are code constants, not environment variables (D20, see [0027](0027-staging-on-cloudflare-workers.md)) |
| 2026-12-06 | An accepted send logs `mail_sent` with the template and the Mailjet message id and uuid |
| 2026-12-08 | The three code emails will gain a link variable besides `code` and `expiresInMinutes` (D4, D13); name and shape pending the tech design of [ADR-0031](0031-code-emails-carry-a-link-that-prefills-the-code.md) |
| 2026-12-08 | The three code emails carry the `link` variable (built from `APP_BASE_URL`, D14) and are sent with Mailjet click tracking disabled so the link is not rewritten (D18); see [ADR-0031](0031-code-emails-carry-a-link-that-prefills-the-code.md) |
