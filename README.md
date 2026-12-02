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

`make setup` installs the JS dependencies, creates `apps/api/.env` from `apps/api/.env.example` if it is missing, starts Postgres and Mailpit and waits until they are healthy, then runs the migrations. `make dev` runs the API and the web app.

| Target | What it does |
|---|---|
| `make help` | List the targets |
| `make setup` | Install deps, create `.env`, start Postgres, run migrations |
| `make install` | Install workspace dependencies |
| `make env` | Create `apps/api/.env` from `.env.example` if missing |
| `make db-up` | Start local Postgres and Mailpit and wait until healthy |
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

The API reads `DATABASE_URL` from its environment and refuses to start without a valid one. Bun loads `apps/api/.env` (gitignored) when you run the API from `apps/api`. Create it by copying the tracked `apps/api/.env.example` (`make env` does this when the file is missing):

```bash
cp apps/api/.env.example apps/api/.env
```

It holds the dev value that matches `compose.yaml`:

```bash
DATABASE_URL=postgres://harness:harness@localhost:5432/harness
```

The API also reads `COOKIE_SECURE` (default `true`). The session cookie is `Secure`, so browsers drop it over plain `http`: set `COOKIE_SECURE=false` in `apps/api/.env` for local http development, and keep it unset in production.

The API also reads an optional `SERVICE_REVISION` (a git hash or image tag, default `dev`), written as `service_revision` on every log line.

### Email (API)

The API sends email over SMTP. It reads these variables and refuses to start when one is missing or invalid:

| Variable | Meaning |
|---|---|
| `SMTP_HOST` | SMTP server host (required) |
| `SMTP_PORT` | SMTP server port, an integer from 1 to 65535 (required) |
| `SMTP_FROM` | Sender, `address` or `Name <address>` (required) |
| `SMTP_USER` | Login, set together with `SMTP_PASSWORD` or not at all |
| `SMTP_PASSWORD` | Password, set together with `SMTP_USER` or not at all |

`apps/api/.env.example` is pre-filled for Mailpit, the local mail catcher that `make db-up` starts next to Postgres: `SMTP_HOST=localhost`, `SMTP_PORT=1025`, `SMTP_FROM="Harness <no-reply@harness.local>"`, no login. Mailpit keeps every message and shows it in its UI at http://localhost:8025. Nothing leaves your machine.

Mailjet example (use the API key as `SMTP_USER` and the secret key as `SMTP_PASSWORD`):

```bash
SMTP_HOST=in-v3.mailjet.com
SMTP_PORT=587
SMTP_USER=<api key>
SMTP_PASSWORD=<secret key>
SMTP_FROM="Harness <no-reply@your-domain.example>"
```

There is no TLS setting: the mode follows from the port and host.

- Port 465 uses implicit TLS.
- Any other port requires STARTTLS, and the send fails if the server does not offer it.
- Clear text is allowed only on `localhost`, `127.0.0.1` and `::1` (that is how Mailpit works).

The mailer contract suite runs against an in-memory fake every time. To also run it against the real SMTP adapter and Mailpit, start Mailpit (`make db-up`), load the `SMTP_*` values from `apps/api/.env.example` into your shell, and set `MAILPIT_URL`:

```bash
MAILPIT_URL=http://localhost:8025 bun run --filter @harness/api test
```

Without `MAILPIT_URL` that run is skipped, so CI never sends an email.

**Upgrading an existing checkout:** `make env` never overwrites `apps/api/.env`. Copy the `SMTP_*` lines from `apps/api/.env.example` into your existing `apps/api/.env`, or the API refuses to start. Run `make db-up` to start Mailpit.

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

One GitHub Actions workflow per part, each triggered only by the paths below (pull requests, and pushes to `main`).

| Workflow | Triggering paths |
|---|---|
| `api.yml` | `apps/api/**`, `packages/contract/**`, `packages/web-client/**`, `package.json`, `tsconfig.base.json`, `bun.lock`, `compose.yaml`, the workflow |
| `web.yml` | `apps/web/**`, `packages/web-client/**`, `packages/contract/**`, `package.json`, `tsconfig.base.json`, `bun.lock`, the workflow |
| `ios.yml` | `apps/ios/**`, the workflow |
| `android.yml` | `apps/android/**`, the workflow |
| `docs.yml` | `docs/**`, `.claude/rules/**`, `README.md`, `scripts/check-docs.ts`, the workflow (checks relative Markdown links and JSON files, so docs-only pull requests get a check too) |

## Contributor setup

### Agentic

The project vendors the [agentic](https://github.com/JohannWilfridCalixte/agent-skills) skills in `.agents/skills/`, linked from `.claude/skills/`: they work after a clone. They need [`bun`](https://bun.sh).

To update them (requires Node.js for `npx`), then commit the result in a PR:

```bash
npx skills@latest update -p -y
```

The project config is in [`.agentic.json`](.agentic.json). To set your own models, run `/agentic-configure --global`.

The project also vendors the Swift skills `swift-routing` ([lowki93/swift-routing](https://github.com/lowki93/swift-routing)), `swift-testing-expert` ([AvdLee/Swift-Testing-Agent-Skill](https://github.com/AvdLee/Swift-Testing-Agent-Skill)) and `swift-concurrency` ([AvdLee/Swift-Concurrency-Agent-Skill](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill)) the same way. Per-app coding rules live in `.claude/rules/{ios,android,web,api}/` and load only when you work on that app (see [ADR 0007](docs/tech/adr/0007-path-scoped-platform-coding-rules.md)).
