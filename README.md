# Harness

A monorepo with an API, a web app and two mobile apps, built around one OpenAPI contract that is generated from the API code.

| Part | Path |
|---|---|
| API (Bun, Hono) | `apps/api` |
| Web (React, Vite) | `apps/web` |
| iOS (SwiftUI) | `apps/ios` |
| Android (Compose) | `apps/android` |
| OpenAPI contract (generated) | `packages/contract` |
| Typed web client (generated types) | `packages/web-client` |

The contract is code-first: `apps/api` produces `packages/contract/openapi.json`, and `packages/web-client` derives its types from it. See [ADR 0005](docs/tech/adr/0005-contract-is-code-first.md) and the [docs](docs/README.md).

## Prerequisites

- All JS parts (API, web, packages): [`bun`](https://bun.sh).
- API database: [Docker](https://docs.docker.com/get-docker/) with Compose v2.
- `make` (preinstalled on macOS and Linux) for the root `Makefile` shortcuts.
- iOS: macOS with Xcode 16+.
- Android: Android Studio, a JDK 21 (use Android Studio's, e.g. `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"` on macOS), and the Android SDK path, set either in `apps/android/local.properties` (`sdk.dir=/path/to/Android/sdk`) or with `ANDROID_HOME`.

## Run, test and build

### Quick start

```bash
make setup
make dev
```

`make setup` installs the JS dependencies, starts Postgres and waits until they are healthy, then runs the migrations. `make dev` runs the API and the web app.

| Target | What it does |
|---|---|
| `make help` | List the targets |
| `make setup` | Install deps, start Postgres, run migrations |
| `make install` | Install workspace dependencies |
| `make db-up` | Start local Postgres and wait until healthy |
| `make db-down` | Stop local Postgres (keeps data) |
| `make db-reset` | Delete local database data, then restart Postgres and migrate |
| `make migrate` | Run the API database migrations |
| `make generate` | Regenerate the OpenAPI contract and web client types |
| `make dev` | Run API and web in dev mode |
| `make build` | Typecheck, then build the web app |
| `make test` | Run all tests |
| `make typecheck` | Typecheck all workspaces |
| `make verify` | Full CI gate |

Or run the commands directly. Install the JS dependencies once, from the root:

```bash
bun install
```

| Part | Run | Test / build |
|---|---|---|
| Everything JS | `bun run dev` (API on :3000, web on :5173, `/api` proxied to the API) | `bun run test`, `bun run typecheck` |
| API | `bun run --filter @harness/api dev` | `bun run --filter @harness/api test` |
| Web | `bun run --filter @harness/web dev` | `bun run --filter @harness/web test`, `... build` |
| web-client | - | `bun run --filter @harness/web-client test` |
| iOS | open `apps/ios/Harness.xcodeproj` in Xcode and run | `xcodebuild -project apps/ios/Harness.xcodeproj -scheme Harness -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build` |
| Android | open `apps/android` in Android Studio and run | `cd apps/android && ./gradlew assembleDebug` |

Each app's full build and test commands, and its test rules, are in `.claude/rules/<app>/testing.md` (`ios`, `android`, `web`, `api`).

### Database (API)

The API uses PostgreSQL through Kysely. `make db-up` starts it locally with Docker and `make migrate` applies the migrations. Or run the commands directly (`--wait` waits for the database healthcheck):

```bash
docker compose up -d --wait
bun run --filter @harness/api migrate
```

The API reads its settings from the environment and refuses to start when one is missing or invalid. The local dev values live in the tracked `apps/api/.env.development`, which matches `compose.yaml`, so there is nothing to copy. Bun loads the env files from the directory it runs in, `apps/api`, in this order, each one overriding the previous:

| File | Tracked | Loaded |
|---|---|---|
| `.env` | no | always |
| `.env.development` | yes | when `NODE_ENV` is unset or `development` (`dev`, `migrate`) |
| `.env.local` | no | always; put your personal overrides here |

`bun test` sets `NODE_ENV=test`, so the tests never read `.env.development`. A server deployment must set `NODE_ENV` (`production`, or `staging` on the Worker): otherwise Bun loads the dev values and the API starts against `localhost` instead of refusing to start.

| Variable | Meaning | Dev value |
|---|---|---|
| `DATABASE_URL` | Postgres connection URL (required) | `postgres://harness:harness@localhost:5432/harness` |
| `COOKIE_SECURE` | `Secure` session cookie, default `true`; browsers drop it over plain `http`, so dev sets `false`. Keep it unset in production | `false` |
| `APP_BASE_URL` | Public web origin of the code links in the sign-up, password reset and email change emails (`<origin>/code-link/<flow>#<code>`). Required outside development (staging sets it in `wrangler.jsonc`); development defaults to `http://localhost:5173` | `http://localhost:5173` |

**Upgrading an existing checkout:** `.env.development` overrides `apps/api/.env`. Move any personal value from `apps/api/.env` to `apps/api/.env.local`, or delete `apps/api/.env`.

The API also reads an optional `SERVICE_REVISION` (a git hash or image tag, default `dev`), written as `service_revision` on every log line. Every log line is one JSON object with `message`, `level` (`info` on `console.info`, `error` on `console.error`), `service_name`, `service_revision` and `environment`.

### Email (API)

The API sends email as [Mailjet](https://www.mailjet.com) template messages (see [ADR 0026](docs/tech/adr/0026-email-sending-via-mailjet-send-api-and-templates.md)).

**Console mode** (only with `NODE_ENV=development`, which `bun run dev` and `make dev` set): nothing is sent and no Mailjet variable is read. The template and its variables, including the code, are logged in the API console as `mail_logged`.

**Mailjet mode** (any other or unset `NODE_ENV`; a deployment should set `NODE_ENV` to `production` or `staging`): the API calls Mailjet. It reads these variables and refuses to start when one is missing or invalid, so a deployment without `NODE_ENV` fails fast instead of logging live codes:

| Variable | Meaning |
|---|---|
| `MAILJET_API_KEY` | Mailjet API key |
| `MAILJET_API_SECRET` | Mailjet API secret |
| `MAIL_FROM` | Sender, `address` (shown as "Harness") or `Name <address>` |

The templates live in `apps/api/mail-templates/<key>/`. The repository is the source of truth: edits made in the Mailjet editor are overwritten on the next push.

```bash
bun run --filter @harness/api mail-templates:push
bun run --filter @harness/api mail-templates:check
```

- `mail-templates:push` creates or updates the templates in Mailjet and prints `name -> id`. The ids are constants in `apps/api/src/shared/mailjet-template-ids.ts`: update them there if a template is recreated.
- `mail-templates:check` sends every template in Mailjet's SandboxMode: nothing is delivered. It needs the three variables `MAILJET_API_KEY`, `MAILJET_API_SECRET` and `MAIL_FROM`, for example in `apps/api/.env.local`.

The GitHub Action `.github/workflows/mail-templates.yml` pushes the templates when a change to them reaches `main` (or when you run it by hand). The job runs only on `main` and uses the `mailjet` environment. Set it up first: create the environment `mailjet` (Settings, Environments), restrict its deployment branches to `main`, and add `MAILJET_API_KEY` and `MAILJET_API_SECRET` as environment secrets.

`GET /health` answers `200` when the database is reachable and `503` when it is not; the API keeps running if the database is down. `bun run generate` and the tests need no database or `DATABASE_URL`. The exceptions are the Kysely repository integration tests (`apps/api/tests/identity/repositories/*.test.ts`): they run only when `DATABASE_URL` is set and the migrations are applied, and are skipped otherwise; api CI sets it.

After any change to the API routes or schemas, regenerate the contract and the client types and commit the result (CI fails otherwise):

```bash
bun run generate
```

Run the JS checks CI relies on (frozen install, typecheck, tests, generate, no diff in `packages/`):

```bash
bun run verify
```

## CI

One GitHub Actions workflow per part (`api.yml`, `web.yml`, `docs.yml`, `ios.yml`, `android.yml`), each run only when its paths below changed. They have no trigger of their own: two workflows call them, after `changes.yml` has worked out which parts changed.

- `pull-request.yml` runs on every pull request: the checks of the parts it touches, in parallel, then `checks`, a job that always reports. `checks` is green when every check that ran passed (a check whose part did not change is skipped and counts as passed) and red when one failed or was cancelled. Require `checks` in the branch protection of `main` (Settings, Branches): one rule covers every part.
- `main.yml` runs on every push to `main`: the checks of the parts the push touched, then deploys staging when the API or the web app changed.

`mail-templates.yml` runs on pushes to `main` that touch its paths.

| Workflow | Runs when these paths change |
|---|---|
| `api.yml` | `apps/api/**`, `packages/contract/**`, `packages/web-client/**`, `package.json`, `tsconfig.base.json`, `bun.lock`, `compose.yaml`, the workflow |
| `web.yml` | `apps/web/**`, `packages/web-client/**`, `packages/contract/**`, `package.json`, `tsconfig.base.json`, `bun.lock`, the workflow |
| `ios.yml` | `apps/ios/**`, the workflow |
| `android.yml` | `apps/android/**`, the workflow |
| `docs.yml` | `docs/**`, `.claude/rules/**`, `README.md`, `scripts/check-docs.ts`, the workflow (checks relative Markdown links and JSON files) |
| `changes.yml` | called by `pull-request.yml` and `main.yml`: flags each part whose paths above changed (diff against the pull request base, or the previous `main` for a push); a change to `changes.yml`, or to the calling workflow (`pull-request.yml` on a pull request, `main.yml` on a push), flags every part |
| `pull-request.yml` | every pull request: runs each of `api.yml`, `web.yml`, `docs.yml`, `ios.yml` and `android.yml` whose part changed, then `checks` |
| `main.yml` | every push to `main` and manual runs: runs each part workflow whose part the push changed, then deploys when `api` or `web` paths changed (see [Staging](#staging)); a manual run from `main` (Actions, Main, Run workflow) runs the ticked parts: api, web, docs, ios, android, and deploys when api or web is ticked |

## Staging

Staging is one Cloudflare Worker serving the API and the web build at <https://harness-staging.kevinbudain.fr> (`/api/health` for a quick check).

It deploys from GitHub Actions only, never from a machine: the `deploy` job of `.github/workflows/main.yml` runs on pushes to `main` that touch the API or the web app, and on a manual run with api or web ticked. Deploys queue, they are not cancelled. The pipeline stops at the first failure, before anything is deployed: first the `api`, `web` and `docs` jobs that the push concerns, in parallel (the same `api.yml`, `web.yml` and `docs.yml` that `pull-request.yml` runs; `api` runs every test against a throwaway Postgres service container, repository suites included), then the `deploy` job, which starts only when every check that ran passed: install, build, migrate the staging database, deploy the Worker, then call `/api/health`.

Configure the GitHub environment `staging` (Settings, Environments) and restrict its deployment branches to `main` (Settings, Environments, staging, Deployment branches): that is the control that guards the secrets, the `if` in the workflow is only a second guard. Then add these environment secrets (all of them secrets, no variables):

| Secret | Used for |
|---|---|
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploying the Worker |
| `DATABASE_URL` | Neon connection string, with `sslmode=require` |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET` | Mailjet, same names as the API variables |
| `MAIL_FROM` | Sender, passed to the Worker as a plain var |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `AVATAR_PUBLIC_BASE_URL` | Avatar storage, see [Avatar storage](#avatar-storage-cloudflare-r2) |
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | Android push, see [Android push (FCM)](#android-push-fcm) |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_TOKEN_KEY` | Strava, see [Strava](#strava) |
| `DOCS_PASSWORD` | At least 16 characters: `/api/docs` and `/api/openapi.json` ask for the user `harness` and this password |

The Cloudflare API token needs `Workers Scripts: Edit` on the account, and the permissions to attach a custom domain: `Workers Routes: Edit` and `DNS: Edit` on the zone `kevinbudain.fr`.

Run the Worker locally against the local database:

```bash
make build
cp apps/api/.dev.vars.example apps/api/.dev.vars
cd apps/api && bunx wrangler dev
```

Then open <http://localhost:8787> (web) and <http://localhost:8787/api/health>.

- Password hashing changed with the Worker: run `make db-reset` once on an existing local database, old hashes no longer verify.
- Staging sends real emails: the `MAIL_FROM` sender must be validated in Mailjet.
- Known limits: the login throttle is per Worker isolate, PBKDF2 iterations are below the OWASP recommendation, and the Workers Paid plan is recommended.

## Avatar storage (Cloudflare R2)

Profile photos live in Cloudflare R2, uploaded straight from the clients with a presigned URL and read from a public URL (see [ADR 0029](docs/tech/adr/0029-user-profile.md)). The API reads these variables; they are required outside development (it refuses to start when one is missing). In development, without them the API starts and only the photo endpoints answer `503 storage_unavailable`.

| Variable | Meaning |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare account id |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | R2 API token credentials (S3-compatible) |
| `R2_BUCKET` | Bucket name |
| `AVATAR_PUBLIC_BASE_URL` | Public base URL of the bucket, no trailing slash |

One-time setup, done by the owner in the Cloudflare dashboard:

1. **Buckets.** R2, Create bucket: one for development (for example `harness-dev`) and one for staging (for example `harness-staging`).
2. **API token.** R2, Manage API tokens, Create API token, permission Object Read & Write, scoped to the two buckets. Copy the Access Key ID and Secret Access Key (shown once).
3. **Staging public URL.** Bucket `harness-staging`, Settings, Custom Domains, connect `media-harness-staging.kevinbudain.fr`. `AVATAR_PUBLIC_BASE_URL` is `https://media-harness-staging.kevinbudain.fr`.
4. **Dev public URL.** Bucket `harness-dev`, Settings, Public Development URL, enable the `r2.dev` URL. `AVATAR_PUBLIC_BASE_URL` is that `https://pub-<id>.r2.dev` URL.
5. **CORS, on both buckets** (Settings, CORS Policy), needed by the web direct PUT:

   ```json
   [
     {
       "AllowedOrigins": ["https://harness-staging.kevinbudain.fr", "http://localhost:5173"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

6. **GitHub `staging` environment** (Settings, Environments, staging): add the secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (the staging bucket) and `AVATAR_PUBLIC_BASE_URL` (`https://media-harness-staging.kevinbudain.fr`).
7. **Local development.** Add the five variables, with the dev bucket values, to `apps/api/.env.local` for `bun run dev`, and to `apps/api/.dev.vars` for `wrangler dev` (both untracked).

Known limits: photos are public by link, and the upload throttle (10 per hour per User) is per Worker isolate on staging.

## Android push (FCM)

Notifications reach the other Android Devices of a User through Firebase Cloud Messaging (HTTP v1, see [ADR 0034](docs/tech/adr/0034-notifications-backend-context-data-api-and-fcm-delivery.md)). The API signs in with a Firebase service account and reads three secrets. All three set selects the FCM sender; any one missing switches push off in every environment: the API still starts and sends no push (the log says `push_disabled` once per start, naming the missing variables, never a value).

| Variable | Meaning |
|---|---|
| `FCM_PROJECT_ID` | Firebase project id |
| `FCM_CLIENT_EMAIL` | `client_email` of the service account key |
| `FCM_PRIVATE_KEY` | `private_key` of the service account key, the PEM text (line breaks may be the two characters `\n`) |

One-time setup, done by the owner:

1. **Firebase project.** In the Firebase console, create a project and add the Android app with the package name `com.harness.app`, then download `google-services.json` (never committed, see the Android app below).
2. **Service account.** Project settings, Service accounts, Generate new private key. Copy `project_id`, `client_email` and `private_key` from the downloaded JSON, then delete the file.
3. **GitHub `staging` environment** (Settings, Environments, staging): add the secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY`. A deploy step uploads them to the Worker as secrets (`wrangler secret bulk`) only when all three are set; with any of them unset the deploy still succeeds and push stays off. They are never in `wrangler.jsonc`.
4. **Local development.** Add the three variables to `apps/api/.env.local` for `bun run dev`, and to `apps/api/.dev.vars` for `wrangler dev` (both untracked). Leave them out to run without push.

**Android app.** Put the downloaded `google-services.json` in `apps/android/app/` (gitignored). The Gradle build applies the Google services plugin only when that file exists, so without it `./gradlew testDebugUnitTest assembleDebug` still passes (CI never has it) and the app runs with push unavailable: no token is sent, the permission card and the blocked banner stay hidden. With it, the app sends its FCM token for the signed-in session (on sign-in, at each launch with a session and on token refresh), shows a localized notification per data message, and a tap opens the Notifications tab. Android 13+ asks for the notification permission once, from a card on the first visit to the Notifications tab; after a refusal, notification settings show a banner with a link to system settings. Log out removes the registration best effort.

A token FCM reports as `UNREGISTERED` is deleted from the API (on Workers the request's database pool stays open until the background sends finish); a session idle for more than 30 days is no push target; any other failure is logged as `push_failed` (reason, HTTP status and count only, never a token) and never fails the action that caused the notification.

## Strava

The Activities tab links a User's Strava account (see [ADR 0037](docs/tech/adr/0037-strava-integration.md)). The API reads three variables. All three valid selects Strava; any one missing, blank or malformed switches it off in every environment: the API still starts, `GET /v1/strava` answers `unavailable` and the page says "Strava is not available." (the log says `strava_disabled` once per start, naming the variables, never a value).

| Variable | Meaning |
|---|---|
| `STRAVA_CLIENT_ID` | Client ID of your Strava API application |
| `STRAVA_CLIENT_SECRET` | Client secret of that application |
| `STRAVA_TOKEN_KEY` | Base64 of 32 random bytes, the key that encrypts the stored tokens: `openssl rand -base64 32` |

1. **Register the Strava app** at [strava.com/settings/api](https://www.strava.com/settings/api). Set the *Authorization Callback Domain* to the host of the web app only, no scheme or path: `localhost` for local development, the staging host for staging. The redirect URI the API sends is `APP_BASE_URL` + `/activities`.
2. **Generate the key** with `openssl rand -base64 32`. Keep it: changing it makes every stored connection unreadable, and those Users have to connect again.
3. **Local**: add the three variables to `apps/api/.env.local` for `make dev` / `bun run dev`, and to `apps/api/.dev.vars` for `wrangler dev` (see `.dev.vars.example`; both untracked). Leave them out to run without Strava.
4. **GitHub `staging` environment**: add the secrets `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `STRAVA_TOKEN_KEY`. A deploy step uploads them to the Worker as secrets (`wrangler secret bulk`) only when all three are set; with any of them unset the deploy still succeeds and Strava stays off. They are never in `wrangler.jsonc`.

Logs carry the `user_id` only, never a token, a secret or an activity name.

## Contributor setup

### Agentic

The project vendors the [agentic](https://github.com/JohannWilfridCalixte/agent-skills) skills in `.agents/skills/`, linked from `.claude/skills/`: they work after a clone. They need [`bun`](https://bun.sh).

To update them (requires Node.js for `npx`), then commit the result in a PR:

```bash
npx skills@latest update -p -y
```

The project config is in [`.agentic.json`](.agentic.json). To set your own models, run `/agentic-configure --global`.

The project also vendors the Swift skills `swift-routing` ([lowki93/swift-routing](https://github.com/lowki93/swift-routing)), `swift-testing-expert` ([AvdLee/Swift-Testing-Agent-Skill](https://github.com/AvdLee/Swift-Testing-Agent-Skill)) and `swift-concurrency` ([AvdLee/Swift-Concurrency-Agent-Skill](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill)) the same way. Per-app coding rules live in `.claude/rules/{ios,android,web,api}/` and load only when you work on that app (see [ADR 0007](docs/tech/adr/0007-path-scoped-platform-coding-rules.md)).
