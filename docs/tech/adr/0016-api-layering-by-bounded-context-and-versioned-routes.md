# 0016 - API layering by bounded context and versioned routes

**Status:** Accepted
**Date:** 2026-11-29

## Context

The first business feature (sign up, log in, log out) needs a code layout for `apps/api` beyond one module per resource. The owner chose names in the domain language, a version prefix and explicit layers (D37-D41).

## Decision

**Routes (D37).** All business routes live under `/v1`; `GET /health` stays unversioned. See [0014](0014-auth-mechanism-and-contract.md) for the table.

**Layers (D39).** Bounded context `identity` in `apps/api/src/identity/`:

| Layer | Folder | Role |
|---|---|---|
| Routes | `routes/` | `createRoute` definitions; `registerIdentity` in `identity/index.ts` registers them on the app |
| Controllers | `controllers/` | HTTP in and out: parse, cookie, status, error mapping |
| Services | `services/` | `UserService` (sign-up, current user), `SessionService` (log-in, log-out, authenticate, log-in throttle) |
| Repositories | `repositories/` | Ports `UserRepository`, `SessionRepository` |
| Database | `database/` | Kysely adapters `user-database.ts`, `session-database.ts` implementing the ports; in-memory doubles live in tests |

Services also depend on a clock. Dependencies point inward: routes call controllers, controllers call services, services call repository ports. Shared kernel in `src/shared/` (config, log, error schema, database); `health` stays apart.

**Light domain model (D40).** `User` and `Session` are plain data types. The rules (email normalisation, password length, 30-day sliding expiry, daily renewal, throttling) live in the services; `normaliseEmail` sits in `domain/email.ts` because both services use it.

**Test seams (D39, supersedes D23).** Services are unit-tested with in-memory repositories and a fake clock, without HTTP or database. Routes are tested in-process through `createApp`. The Kysely adapters in `database/` run the port contract suites as an integration test that runs only when `DATABASE_URL` is set.

**Naming (D38).** User everywhere: tables `users` and `user_sessions` (`user_id`), routes, types. Account is retired. Migration 0001 is edited in place, never merged or deployed (D41).

## Rationale

Domain-named, layered code keeps HTTP concerns out of the rules, so each rule is tested without a server or database. A version prefix allows later contract migrations.

## Alternatives Considered

- Rich domain entities with behaviour: rejected for now, more files for little gain at this size (D40).
- One module per resource, handlers holding the logic: rejected, rules would be tested only through HTTP.

## Consequences

- More files per feature; each layer has one job.
- Clients and the generated contract use `/v1` paths.
- Rules in services may need richer entities if the domain grows.

## History

| Date | Change |
|---|---|
| 2026-11-29 | Created (D37, D38, D39, D40, D41) |
| 2026-11-29 | Kysely adapters moved from `repositories/` to `database/` (`user-database.ts`, `session-database.ts`); routes registered by `registerIdentity`; `normaliseEmail` in `domain/` (D42). |
