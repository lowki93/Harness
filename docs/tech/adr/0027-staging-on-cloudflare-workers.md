# 0027 - Staging on Cloudflare Workers

**Status:** Accepted
**Date:** 2026-12-05

## Context

Harness only runs on a developer machine: web uses the Vite proxy, mobile uses an ngrok tunnel ([ADR-0009](0009-front-request-layers.md) D45), and real email delivery was deferred to the first deploy ([ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md)). [ADR-0012](0012-login-and-sign-up-throttling.md) said to revisit the in-memory throttle at deployment. The work item `cloudflare-staging-deploy` adds a shared staging environment. Behaviour: [staging-environment.md](../../product/staging-environment.md).

## Decision

D ids are from the work item `decisions.md`.

- **Scope (D2).** Staging only, deployed by GitHub Actions on push to `main` and on manual dispatch, never from a developer machine. Out of scope: production, per-PR previews, staging-specific Mailjet templates, automated rollback. Existing per-part CI workflows are unchanged.
- **Real emails (D3).** No Mailjet sandbox: staging sends real emails, so sign-up, password reset and email change work end to end.
- **Throttle (D4).** The in-memory login and sign-up throttle is per isolate on Workers and nearly ineffective: a known staging limit. The client IP is read from `CF-Connecting-IP` on Workers. A shared store (Durable Object or Rate Limiting binding) is decided before production.
- **Mobile environment picker (D5, D9).** iOS and Android debug builds open a picker by shaking the device: dev (ngrok tunnel to the local API) or staging (`https://harness-staging.kevinbudain.fr/api`). Release builds are fixed to staging and have no picker. First install defaults to staging, the choice persists, and switching clears the stored session token and returns to log-in. This supersedes "ngrok for every build" (D45 of ADR-0009).
- **Routing (D6).** `/api/*` goes to the API with the `/api` prefix stripped; every other path is a static asset of the web build, with unknown paths falling back to `index.html`. The API is not exposed at the root. `/api/docs` and `/api/openapi.json` are behind Basic auth (user `harness`, secret `DOCS_PASSWORD`, at least 16 characters) outside development, and not served when no password is set; the Swagger URL works under `/api`. The web client is unchanged (it already calls relative `/api`).
- **Pipeline (D7).** `deploy-staging.yml` first calls `api.yml`, `web.yml` and `docs.yml` in parallel as reusable workflows, so `main` runs the same checks as pull requests (`api` runs every test against a throwaway Postgres service container, D18). The `deploy` job needs all three: `make install`, `make build`, `make migrate` on staging, `wrangler deploy --env staging`, then a smoke `GET /api/health` that must return 200. The first failure stops the pipeline. `api.yml`, `web.yml` and `docs.yml` no longer trigger on pushes to `main` themselves. The staging `DATABASE_URL` is given only to the staging migrate step, so tests never touch the staging database. One deploy at a time: a newer push waits and a running deploy is never cancelled.
- **Configuration (D8).** Every value lives as a secret of the GitHub `staging` environment, under the name the API reads: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL`, `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAIL_FROM`, `DOCS_PASSWORD`. `MAIL_FROM` is passed to the Worker as a var, the others as Worker secrets. The Mailjet template ids are constants in the API code, not variables (D20).
- **Identity (D10).** `NODE_ENV=staging` (Mailjet mode, `environment=staging` in logs) and `SERVICE_REVISION` is the deployed commit SHA.

## Rationale

- A single origin keeps the SameSite=Strict cookie and the no-CORS design ([ADR-0014](0014-auth-mechanism-and-contract.md)).
- Reusing the make targets keeps local and CI behaviour identical.
- A half-cancelled deploy after a migration is worse than a queued one.
- ngrok is a developer-machine tunnel, useless to testers, and a dev token is not valid on staging.
- A shared throttle store is not needed for a staging-only environment.

## Consequences

- Anyone can try the product without the developer's machine, and real emails are exercised.
- Throttling on staging is weak until a shared store exists; this blocks production.
- Staging sends real emails: the sender address must be validated and test accounts need real inboxes.
- Migrations are append-only after the first deploy ([ADR-0016](0016-api-layering-by-bounded-context-and-versioned-routes.md) allowed editing 0001 only while nothing was deployed).
- No automated rollback.
- PBKDF2 at 100000 iterations is below OWASP's 600000: revisit before production. The Workers Paid plan is recommended for CPU time.
- Local databases holding argon2 hashes must be reset (`make db-reset`).
- Two runtimes to keep working: Bun locally and in tests, Workers in staging.

## Runtime adaptations

- **Password hashing (D11).** `Bun.password` is unavailable on Workers, so passwords use PBKDF2-HMAC-SHA256 through WebCrypto: 100000 iterations (the Workers maximum), a 16-byte random salt, stored as `$pbkdf2-sha256$i=<n>$<salt>$<hash>` so iterations can be raised later, with a constant-time compare. Local argon2 hashes are no longer verified: run `make db-reset` locally; staging starts empty. No dependency and no 72-byte truncation (passwords up to 128 characters).
- **Database driver (D12).** `pg` everywhere. On Workers it connects to Neon over TLS through `nodejs_compat` TCP sockets, with a pool created per request and ended with `ctx.waitUntil`; errors emitted after `end()` (closing sockets) are not logged. Bun dev, tests and migrations are unchanged. `@neondatabase/serverless` is not used.
- **Entry points (D13).** `src/index.ts` stays the Bun entry. `src/worker.ts` builds the app (config, services, throttles, mailer) once per isolate from `env`, opens only the pool per request, keeps every mail send alive with `ctx.waitUntil`, strips `/api` and delegates to `createApp`. The log environment comes from config, not `process.env` at import. The client IP is injected: `CF-Connecting-IP` on Workers, `getConnInfo` on Bun. The `Env` type is hand-written, without `@cloudflare/workers-types`.
- **Worker config (D14).** `apps/api/wrangler.jsonc` (`wrangler` is a devDependency of `@harness/api`): `main` is `src/worker.ts`, `nodejs_compat`, observability enabled, assets from `../web/dist` with the single-page-application fallback and `run_worker_first: ["/api/*"]`. `env.staging` is named `harness-staging`, with a `custom_domain` route on `harness-staging.kevinbudain.fr` and the var `NODE_ENV=staging`. `.dev.vars` and `.wrangler/` are git-ignored; `.dev.vars.example` holds local values for the Docker Postgres, no secrets.
- **Mailjet client (D15).** `fetch` `POST https://api.mailjet.com/v3.1/send` with Basic auth and `AbortSignal.timeout(10s)`, in a mailer that takes an injectable `fetch` (no `MailjetClient` interface). `node-mailjet` stays only for the CI mail-templates script (axios relies on Node `http`, fragile on Workers).
- **Deploy workflow (D16).** `cloudflare/wrangler-action@v3` pinned by SHA, `workingDirectory: apps/api`, command `deploy --env staging`, with `SERVICE_REVISION` (the commit sha) passed through the action's `vars:` input (wrangler-action v3 drops `vars:` when the command carries `--var`). The deploy job runs only on `main`. Worker secrets `DATABASE_URL`, `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `DOCS_PASSWORD`; Worker var `MAIL_FROM`; all read from GitHub `staging` secrets of the same name. No new make target; the README documents `wrangler dev`.
- **Test seams (D17).** API: the Worker handler through an injectable factory (prefix strip, env config), hasher unit tests, the fetch Mailjet client with a fake `fetch`; existing tests use the hasher instead of `Bun.password.verify`. Mobile: environment store tests (default staging, persistence, log out on switch). Deploy: `wrangler deploy --dry-run --env staging` and a local `wrangler dev` smoke, no new CI job.

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created |
| 2026-12-05 | Recorded the runtime adaptations (D11-D17) |
| 2026-12-05 | Amended D16 after review rounds 1-2: `deploy --env staging`, `SERVICE_REVISION` through `vars:`, deploy job on `main` only |
| 2026-12-05 | Amended D7 (D18): the deploy job runs the full API tests, repository suites included, against a throwaway Postgres service container before migrating staging |
| 2026-12-05 | Amended D8 (D19): the six `MAILJET_TEMPLATE_*` ids are hard-coded in `wrangler.jsonc`; only `MAIL_FROM` stays a GitHub variable |
| 2026-12-05 | Amended D8 (D20, supersedes D19): the Mailjet template ids are constants in `apps/api/src/shared/mailjet-template-ids.ts`, removed from `wrangler.jsonc` and the README |
| 2026-12-05 | Amended D8 after the first deploy: GitHub `staging` holds only secrets, named as the API reads them (`MAILJET_API_SECRET`, `CLOUDFLARE_ACCOUNT_ID` and `MAIL_FROM` are secrets) |
| 2026-12-05 | Amended D7: the deploy job needs the `api`, `web` and `docs` workflows, called as reusable workflows, instead of running its own tests |
| 2026-12-05 | Amended D6: `/api/docs` and `/api/openapi.json` behind Basic auth (`DOCS_PASSWORD`) outside development; the pool connect timeout is 10 s so a suspended Neon compute can wake up |
| 2026-12-06 | Amended D8: avatar storage ([ADR-0029](0029-user-profile.md)) adds the `staging` secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `AVATAR_PUBLIC_BASE_URL`, and a public R2 bucket on the custom domain `media-harness-staging.kevinbudain.fr` |
| 2026-12-08 | `/.well-known/*` is routed to the Worker (`run_worker_first`) to serve the association files, and `APP_BASE_URL` is a committed `wrangler.jsonc` var; see [ADR-0031](0031-code-emails-carry-a-link-that-prefills-the-code.md) (D14, D15) |
| 2026-12-17 | Amended D8: the Strava integration ([ADR-0037](0037-strava-integration.md), D29) adds the optional `staging` secrets `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `STRAVA_TOKEN_KEY`, uploaded by a `wrangler secret bulk` step only when all three are set |
