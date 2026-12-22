---
paths:
  - "apps/api/**"
---

# API Conventions

Rules for `apps/api`, the Hono API. The OpenAPI contract is generated from this code (ADR 0005).

## 1) Stack

- Hono through `OpenAPIHono` from `@hono/zod-openapi`. Import `z` and `createRoute` from the same package.
- Bun is the package manager and the local runtime; staging runs the API on Cloudflare Workers (ADR 0006, 0027). Dependency versions are pinned exactly.
- Formatting follows the existing code: no semicolons, double quotes, 2-space indent, trailing commas in multi-line literals.
- TypeScript is strict. Do not weaken the flags in `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`.
- Read env vars with bracket access (`process.env["PORT"]`, or the same on the env record), as `noUncheckedIndexedAccess` requires.

## 2) Layout by bounded context (ADR 0016)

- One folder per bounded context in `src/` (example: `src/identity/`), with one subfolder per layer:
  - `routes/`: `createRoute` definitions only. `registerIdentity` in the context's `index.ts` registers them (`app.ts` calls it).
  - `controllers/`: HTTP in and out (parse, cookies, status, error mapping). No business rules.
  - `services/`: business rules, no HTTP. They depend on repository ports and a clock.
  - `repositories/`: ports only (interfaces such as `UserRepository`).
  - `database/`: the Kysely adapters that implement those ports, named `<aggregate>-database.ts` (example: `user-database.ts` exports `createUserDatabase`). In-memory doubles live in `tests/`.
- Calls go one way: routes, controllers, services, repository ports. Controllers never reach a repository.
- Domain types are plain data; the rules live in services (light domain model). Small pure helpers shared by several services may live in `domain/` (example: `normaliseEmail` in `domain/email.ts`).
- `src/shared/` is the shared kernel (config, log, error schema, database). `health` stays outside any context.
- Business routes live under `/v1` (example: `/v1/auth/log-in`). `/health` is unversioned.
- Business routes are top-level resources per bounded context under `/v1` (`/v1/<resource>`), sub-resources nested (example: `/v1/notifications/settings`). The User comes from the session: never a user id nor a `users/me` segment in a path.
- `/v1/users/me` is only for attributes of the User (profile, profile photo, email, password, User deletion); `apps/api/tests/app.test.ts` keeps a closed list of its operations.
- The API docs are grouped by domain, like the paths: one OpenAPI tag per top-level resource, declared with a description in `src/shared/openapi-tags.ts` (example: `/v1/passkeys/{id}` is tagged Passkeys; `/v1/users/me` is tagged Account). A new resource gets its own tag, and a route moved to another resource takes that resource's tag. `apps/api/tests/app.test.ts` enforces it.
- Each context mounts `requireSession` on its own prefixes, `registerX(app, requireSession)` (examples: Strava and notifications).
- Schemas are named with `.openapi("Name")`, in PascalCase, and exported so tests reuse them.
- Routes are named `<action>Route` (example: `logInRoute`).
- Every response status a route can return is declared in `responses`, with a description and a schema.

## 3) Route registration

- Register every API route with `app.openapi(route, handler)`: business routes in their context's `registerIdentity`-style function, `/health` in `src/app.ts`.
- Return typed status responses: `context.json(body, 200)`. Use `as const` on literal values the schema narrows.
- Never use plain `app.get`, `app.post`, etc. for API routes: they escape the contract. Plain methods are for tooling only (example: `/docs`).

## 4) Contract is code-first

- After any route or schema change, run `bun run generate`, then commit the changes in `packages/contract` and `packages/web-client`.
- CI fails when generated files drift from the code. Never edit generated files by hand.

## 5) Validation at trust boundaries

- Validate everything crossing a trust boundary with Zod.
- Request params, query, headers and body are validated through the route definition (`request` in `createRoute`), not inside the handler.
- Config is parsed with Zod from an env record: `process.env` on Bun, the Worker `env` binding on Workers (example: `PORT` in `src/index.ts`, with a default and range).
- Never read raw `process.env` or `request` values outside a parsed schema.

## 6) Skills to load

- Always: `agentic-typescript-engineer`, `agentic-code-testing`.
- `agentic-clean-architecture` for business logic (domain, use cases, validation, state transitions).
- `agentic-write-instrumented-code` when adding logging or tracing.
