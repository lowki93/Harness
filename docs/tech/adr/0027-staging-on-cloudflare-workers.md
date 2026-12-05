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
- **Routing (D6).** `/api/*` goes to the API with the `/api` prefix stripped; every other path is a static asset of the web build, with unknown paths falling back to `index.html`. The API is not exposed at the root. `/api/docs` and `/api/openapi.json` stay public and the Swagger URL works under `/api`. The web client is unchanged (it already calls relative `/api`).
- **Pipeline (D7).** `make install`, `make test`, `make build`, `make migrate`, `wrangler deploy --env staging`, then a smoke `GET /api/health` that must return 200. The first failure stops the job. `DATABASE_URL` is given only to the migrate step, so tests never touch the staging database. One deploy at a time: a newer push waits and a running deploy is never cancelled.
- **Configuration (D8).** `MAIL_FROM` and the six `MAILJET_TEMPLATE_*` ids are GitHub `staging` environment variables passed to the Worker as vars. The GitHub secret `MAILJET_SECRET_KEY` is mapped to the API variable `MAILJET_API_SECRET` in the workflow.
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

## Runtime adaptations

To be completed by the tech plan (hashing, database driver, entry point).

## History

| Date | Change |
|---|---|
| 2026-12-05 | Created |
