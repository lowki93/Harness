# Staging environment

A shared, always-on copy of Harness that anyone can try without the developer's machine. Decisions: [ADR-0027](../tech/adr/0027-staging-on-cloudflare-workers.md).

## What it is

- URL: `https://harness-staging.kevinbudain.fr`. One origin serves the web app and the API.
- Rebuilt automatically on every push to `main`, or on demand from GitHub (manual run, e.g. after changing a secret). It is never deployed from a developer machine.
- Production and per-PR previews do not exist.

## Behaviour

| Area | What the user sees |
|---|---|
| Web | The web app loads at `/`. A reload on a client route (e.g. `/account`) loads the app, not a 404. |
| API | Under `/api/<path>` (e.g. `/api/health` returns 200 `{status:"ok",database:"ok"}`). Not reachable at `/health` or `/v1/*`. |
| API docs | `/api/docs` and `/api/openapi.json` ask for a username and password (Basic auth: user `harness`, password `DOCS_PASSWORD`). Without `DOCS_PASSWORD` they are not served (404). Locally (`NODE_ENV=development`) `/docs` stays open. |
| Session | The `harness_session` cookie is Secure, HttpOnly, SameSite=Strict on the staging host; the user stays logged in as locally. |
| Emails | Real emails through Mailjet, no sandbox: sign-up code, password reset, email change and notices. Use real inboxes the team owns; the sender address must be validated in Mailjet. |
| Logs | Cloudflare observability shows logs tagged environment `staging` and the deployed commit. |

## Deploy rules

- A deploy installs, tests, builds, migrates the staging database, deploys, then checks `/api/health` returns 200. The first failure stops it and nothing is deployed.
- Tests never see the staging database.
- Only one deploy runs at a time; a newer push waits and a running deploy is never cancelled.
- After the first deploy, migrations are append-only.

## Mobile

- Debug builds (iOS, Android): shaking the device opens a sheet listing dev (ngrok URL) and staging (`https://harness-staging.kevinbudain.fr/api`), with a checkmark on the active one.
- First install: staging is active. The choice is remembered across launches.
- Switching environment clears the stored session and shows log-in; picking the active one changes nothing.
- Release builds: no picker, always staging.

## Known limits

- Login and sign-up throttles are per Worker isolate, so nearly ineffective. Accepted for staging; a shared store is decided before any production.
- No automated rollback (Cloudflare's dashboard rollback is available by hand).
- Staging uses the Mailjet templates pushed by the existing `mail-templates` workflow; there are no staging-specific templates.
